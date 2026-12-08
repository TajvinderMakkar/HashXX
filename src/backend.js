const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Hash algorithms
function computeHash(data, algorithm) {
  const normalizedAlgo = {
    'md5': 'md5',
    'sha1': 'sha1',
    'sha256': 'sha256',
    'sha3': 'sha3-256'
  }[algorithm] || 'sha256';
  
  return crypto.createHash(normalizedAlgo).update(data).digest('hex');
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
  try {
    let data = fs.readFileSync(filePath);
    
    for (let i = 0; i < rounds; i++) {
      const hash = computeHash(data, algorithm);
      data = Buffer.from(hash);
    }
    
    return data.toString();
  } catch (err) {
    throw new Error(`Cannot read file: ${err.message}`);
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

// Check GPU (placeholder - will add native addon later)
function checkGPU() {
  return {
    available: false,
    info: 'GPU Not Available (CPU Mode)',
    message: 'CPU hashing active. GPU support coming soon.'
  };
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
  checkGPU,
  runBenchmark,
  computeHash
};
