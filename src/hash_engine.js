// Runs a hashing job on the engine the user picked.
//   CPU: a pool of worker threads, streaming each file.
//   GPU: native/gpu_hash.exe (CUDA) streams many files side by side. One GPU
//        thread is much slower than a CPU core, so it only wins with many files
//        or many rounds.
const { Worker } = require('worker_threads');
const { spawn } = require('child_process');
const readline = require('readline');
const path = require('path');
const fs = require('fs');
const os = require('os');

// A packaged app cannot execute files from inside app.asar
const GPU_EXE = path.join(__dirname, '..', 'native', 'gpu_hash.exe').replace('app.asar', 'app.asar.unpacked');
const GPU_BATCH_FILES = 1024;

const gpuBackendReady = () => fs.existsSync(GPU_EXE);

function startGPU() {
  const child = spawn(GPU_EXE, [], { windowsHide: true });
  const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  child.on('error', () => {});
  child.stdin.on('error', () => {});

  return {
    // Calls onFile(position, hex or null) as files finish, onBytes as data is hashed
    async hash(paths, algorithm, rounds, onFile, onBytes) {
      child.stdin.write([`${algorithm} ${rounds} ${paths.length}`, ...paths, ''].join(String.fromCharCode(10)));
      while (true) {
        const { value, done } = await lines.next();
        if (done) throw new Error('GPU process stopped');
        if (value === 'END') return;
        const [kind, first, second] = value.split(' ');
        if (kind === 'P') onBytes(Number(first));
        else if (kind === 'R') onFile(Number(first), second === 'ERR' ? null : second);
      }
    },
    stop: () => child.kill()
  };
}

async function runOnGPU(job, indexes, report) {
  const gpu = startGPU();
  job.stoppers.add(gpu.stop);
  const leftover = [];
  // Biggest first, so large files run side by side instead of one at the end
  const order = [...indexes].sort((a, b) => job.files[b].size - job.files[a].size);
  let unconfirmed = 0; // progress counted for files that are not finished yet

  try {
    for (let start = 0; start < order.length && !job.cancelled; start += GPU_BATCH_FILES) {
      const batch = order.slice(start, start + GPU_BATCH_FILES);
      const paths = batch.map(i => job.files[i].path);
      const hashes = batch.map(() => ({}));

      for (const [a, algorithm] of job.algorithms.entries()) {
        const last = a === job.algorithms.length - 1;
        await gpu.hash(paths, algorithm, job.rounds, (n, hex) => {
          if (hex) hashes[n][algorithm] = hex;
          if (!last) return;
          // Anything the GPU could not read is retried on the CPU for a real error message
          if (Object.keys(hashes[n]).length < job.algorithms.length) return leftover.push(batch[n]);
          unconfirmed -= job.files[batch[n]].size;
          report.result({ index: batch[n], hashes: hashes[n], engine: 'GPU' });
        }, bytes => {
          // every algorithm reads the files again, so each pass is a share of the work
          const share = bytes / job.algorithms.length;
          unconfirmed += share;
          report.bytes(share);
        });
      }
    }
  } catch (err) {
    if (!job.cancelled) report.warning(`GPU failed (${err.message}), CPU used instead`);
    report.bytes(-Math.max(0, unconfirmed)); // the CPU will count these again
    const finished = report.finished();
    return indexes.filter(i => !finished.has(i));
  } finally {
    job.stoppers.delete(gpu.stop);
    gpu.stop();
  }
  return leftover;
}

function runOnCPU(job, indexes, report) {
  if (indexes.length === 0 || job.cancelled) return Promise.resolve();
  const size = Math.max(1, Math.min(4, os.cpus().length - 1, indexes.length));
  let next = 0;

  return Promise.all(Array.from({ length: size }, () => new Promise(resolve => {
    const worker = new Worker(path.join(__dirname, 'hash_worker.js'));
    let current;
    const stop = () => { worker.terminate(); resolve(); };
    job.stoppers.add(stop);

    const feed = () => {
      if (job.cancelled || next >= indexes.length) {
        job.stoppers.delete(stop);
        return stop();
      }
      current = indexes[next++];
      worker.postMessage({ path: job.files[current].path, algorithms: job.algorithms, rounds: job.rounds, key: job.key });
    };

    worker.on('message', message => {
      if (message.bytes) report.bytes(message.bytes);
      if (!message.done) return;
      report.result({ index: current, hashes: message.hashes, error: message.error, engine: 'CPU' });
      feed();
    });
    worker.on('error', err => {
      report.warning(`Worker crashed: ${err.message}`);
      resolve();
    });
    feed();
  })));
}

// files: [{ path, size }]. onProgress gets new results a few times a second.
function createJob({ files, algorithms, rounds = 1, engine = 'auto', key }, onProgress) {
  const job = { files, algorithms, rounds, key, cancelled: false, stoppers: new Set() };
  const finished = new Set();
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  let doneBytes = 0;
  let pending = [];
  let warning = '';

  const flush = () => {
    onProgress({ done: finished.size, total: files.length, doneBytes, totalBytes, results: pending });
    pending = [];
  };
  const report = {
    bytes: n => doneBytes += n,
    result: r => { finished.add(r.index); pending.push(r); },
    warning: text => warning = text,
    finished: () => finished
  };

  async function run() {
    const timer = setInterval(flush, 250);
    try {
      let forCPU = files.map((f, i) => i);
      // "auto" uses the CPU: it is the faster choice for hashing files
      if (engine.startsWith('cuda') && !key && gpuBackendReady()) {
        forCPU = await runOnGPU(job, forCPU, report);
      }
      await runOnCPU(job, forCPU, report);
      if (!job.cancelled && finished.size < files.length) {
        warning = warning || 'Some files were not processed';
      }
    } finally {
      clearInterval(timer);
      flush();
    }
    return { cancelled: job.cancelled, warning };
  }

  return {
    run,
    cancel() {
      job.cancelled = true;
      job.stoppers.forEach(stop => stop());
    }
  };
}

module.exports = { createJob, gpuBackendReady };
