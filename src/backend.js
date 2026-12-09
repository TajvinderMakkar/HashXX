const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { createHasher } = require('./hashers');
const { execFile } = require('child_process');

let selectedEngine = 'auto'; // Global engine selection

// Run a system tool; returns '' if it is missing or fails
function run(command, args) {
  return new Promise(resolve => {
    execFile(command, args, { encoding: 'utf8', timeout: 15000, windowsHide: true },
      (err, stdout) => resolve(err ? '' : stdout.trim()));
  });
}

// List GPUs. `wmic` no longer exists on new Windows 11 builds, so ask CIM,
// and use nvidia-smi for NVIDIA VRAM (CIM caps AdapterRAM at 4 GB).
async function detectGPUs() {
  const [cimOut, smiOut] = await Promise.all([
    process.platform === 'win32'
      ? run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
          'Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM | ConvertTo-Json -Compress'])
      : '',
    run('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'])
  ]);

  let adapters = [];
  try {
    adapters = cimOut ? [].concat(JSON.parse(cimOut)) : [];
  } catch (err) {
    console.log('GPU list parse failed:', err.message);
  }

  const nvidia = smiOut.split('\n').filter(Boolean).map(line => {
    const [name, mb] = line.split(',').map(part => part.trim());
    return { name, vram_mb: Number(mb) || 0 };
  });

  // nvidia-smi can see a card that CIM did not report
  nvidia.forEach(card => {
    if (!adapters.some(a => a.Name === card.name)) adapters.push({ Name: card.name });
  });

  return adapters.filter(a => a.Name).map((adapter, id) => {
    const name = adapter.Name.trim();
    const smi = nvidia.find(card => card.name === name);
    const cuda = Boolean(smi) || /nvidia|geforce|quadro/i.test(name);
    const integrated = /intel.*(uhd|iris|hd graphics)|radeon\(tm\) graphics/i.test(name);
    return {
      id,
      name,
      kind: integrated ? 'igpu' : (cuda || /radeon|\barc\b/i.test(name) ? 'dgpu' : 'gpu'),
      vram_mb: smi ? smi.vram_mb : Math.round((adapter.AdapterRAM || 0) / 1048576),
      cuda
    };
  });
}

let gpuCache = null; // detection takes a second or two, so do it once

// Get system devices (CPU + GPU info)
async function getDevices() {
  const cpus = os.cpus();
  gpuCache = gpuCache || detectGPUs();

  return {
    cpu: {
      name: cpus[0].model.replace(/\s+/g, ' ').trim(),
      threads: cpus.length // os.cpus() lists logical processors
    },
    gpus: await gpuCache
  };
}

// Set engine selection
function selectEngine(engine) {
  selectedEngine = engine;
  console.log('Engine selected:', engine);
  return { success: true, engine };
}

// Hash algorithms
function computeHash(data, algorithm) {
  return createHasher(algorithm).update(data).digest();
}

// Hash text with rounds
function hashText(text, algorithm, rounds = 1) {
  let data = Buffer.from(text);
  
  for (let i = 0; i < rounds; i++) {
    const hash = computeHash(data, algorithm);
    data = Buffer.from(hash);
  }
  
  return data.toString();
}

// Hash file with rounds
function hashFile(filePath, algorithm, rounds = 1) {
  let fd;
  try {
    // Read in 4 MB pieces so a huge file never has to fit in memory
    fd = fs.openSync(filePath, 'r');
    const hasher = createHasher(algorithm);
    const buffer = Buffer.allocUnsafe(4 * 1024 * 1024);
    let length;
    while ((length = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hasher.update(buffer.subarray(0, length));
    }
    let hex = hasher.digest();

    for (let i = 1; i < rounds; i++) {
      hex = computeHash(Buffer.from(hex), algorithm);
    }

    return hex;
  } catch (err) {
    throw new Error(`Cannot read file: ${err.message}`);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

// HMAC mode
function hashWithHmac(text, algorithm, salt) {
  const normalizedAlgo = {
    'md5': 'md5',
    'sha1': 'sha1',
    'sha256': 'sha256',
    'sha3': 'sha3-256'
  }[algorithm] || 'sha256';
  
  return crypto.createHmac(normalizedAlgo, salt).update(text).digest('hex');
}

// Benchmark
function runBenchmark(algorithm) {
  const testData = Buffer.alloc(10 * 1024 * 1024); // 10MB
  crypto.randomFillSync(testData);
  
  const start = Date.now();
  computeHash(testData, algorithm);
  const end = Date.now();
  
  const timeMs = end - start;
  const speedMBps = (10 / (timeMs / 1000)).toFixed(2);
  
  return {
    algorithm,
    time: timeMs,
    speed: speedMBps,
    results: `Algorithm: ${algorithm}\nTime: ${timeMs}ms\nSpeed: ${speedMBps} MB/s\nMode: CPU`
  };
}

module.exports = {
  hashText,
  hashFile,
  hashWithHmac,
  runBenchmark,
  computeHash,
  getDevices,
  selectEngine
};
