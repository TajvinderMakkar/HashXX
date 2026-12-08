// Runs a hashing job on the engine the user picked.
//   CPU: a pool of worker threads, streaming each file.
//   GPU: native/gpu_hash.exe (CUDA) hashes small files in batches. A GPU thread
//        is far too slow for one big file, so big files stay on the CPU.
const { Worker } = require('worker_threads');
const { spawn } = require('child_process');
const readline = require('readline');
const path = require('path');
const fs = require('fs');
const os = require('os');

// A packaged app cannot execute files from inside app.asar
const GPU_EXE = path.join(__dirname, '..', 'native', 'gpu_hash.exe').replace('app.asar', 'app.asar.unpacked');
const GPU_MAX_FILE = 4 * 1024 * 1024;   // must match gpu_hash.cu
const GPU_BATCH_BYTES = 64 * 1024 * 1024;
const GPU_BATCH_FILES = 1024;

const gpuBackendReady = () => fs.existsSync(GPU_EXE);

function startGPU() {
  const child = spawn(GPU_EXE, [], { windowsHide: true });
  const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  child.on('error', () => {});
  child.stdin.on('error', () => {});

  return {
    async hash(paths, algorithm, rounds) {
      child.stdin.write(`${algorithm} ${rounds} ${paths.length}\n${paths.join('\n')}\n`);
      const out = [];
      while (out.length < paths.length) {
        const { value, done } = await lines.next();
        if (done) throw new Error('GPU process stopped');
        out.push(value.startsWith('OK ') ? value.slice(3) : null);
      }
      return out;
    },
    stop: () => child.kill()
  };
}

async function runOnGPU(job, indexes, report) {
  const gpu = startGPU();
  job.stoppers.add(gpu.stop);
  const leftover = [];
  let next = 0;

  try {
    while (next < indexes.length && !job.cancelled) {
      const batch = [];
      let bytes = 0;
      while (next < indexes.length && batch.length < GPU_BATCH_FILES && bytes < GPU_BATCH_BYTES) {
        bytes += job.files[indexes[next]].size;
        batch.push(indexes[next++]);
      }

      const paths = batch.map(i => job.files[i].path);
      const perAlgorithm = [];
      for (const algorithm of job.algorithms) {
        perAlgorithm.push(await gpu.hash(paths, algorithm, job.rounds));
      }

      batch.forEach((index, n) => {
        // Anything the GPU could not read is retried on the CPU for a real error message
        if (perAlgorithm.some(list => !list[n])) return leftover.push(index);
        const hashes = {};
        job.algorithms.forEach((algorithm, a) => hashes[algorithm] = perAlgorithm[a][n]);
        report.bytes(job.files[index].size);
        report.result({ index, hashes, engine: 'GPU' });
      });
    }
  } catch (err) {
    if (!job.cancelled) report.warning(`GPU failed (${err.message}), CPU used instead`);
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
        const small = forCPU.filter(i => files[i].size <= GPU_MAX_FILE);
        const big = forCPU.filter(i => files[i].size > GPU_MAX_FILE);
        const leftover = small.length ? await runOnGPU(job, small, report) : [];
        forCPU = leftover.concat(big);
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
