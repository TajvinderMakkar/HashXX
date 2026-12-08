// Hashes one file at a time off the main thread. The file is read in chunks,
// so memory use stays the same for a 1 KB file and a 100 GB file.
const { parentPort } = require('worker_threads');
const { createHasher, createHmacHasher } = require('./hashers');
const fs = require('fs');

const buffer = Buffer.allocUnsafe(4 * 1024 * 1024);

parentPort.on('message', ({ path, algorithms, rounds, key }) => {
  let fd;
  try {
    fd = fs.openSync(path, 'r');
    // All algorithms are fed from a single read of the file
    const hashers = algorithms.map(a => key ? createHmacHasher(a, key) : createHasher(a));
    let unreported = 0;
    let lastReport = Date.now();
    let length;

    while ((length = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      const chunk = buffer.subarray(0, length);
      hashers.forEach(h => h.update(chunk));
      unreported += length;
      if (Date.now() - lastReport > 200) {
        parentPort.postMessage({ bytes: unreported });
        unreported = 0;
        lastReport = Date.now();
      }
    }

    const hashes = {};
    algorithms.forEach((algorithm, i) => {
      let hex = hashers[i].digest();
      // Extra rounds re-hash the hex text (same rule as backend.hashText)
      for (let r = 1; r < rounds; r++) {
        hex = createHasher(algorithm).update(hex).digest();
      }
      hashes[algorithm] = hex;
    });

    parentPort.postMessage({ bytes: unreported, done: true, hashes });
  } catch (err) {
    parentPort.postMessage({ done: true, error: err.message });
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
});
