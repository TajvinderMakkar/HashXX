const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const backend = require('./backend');
const { createJob, gpuBackendReady } = require('./hash_engine');
const { detectTypes } = require('./detect');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#1a1a1a',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    },
    frame: true,
    icon: path.join(__dirname, '../assets/icon.png')
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  
  // DevTools only with `npm run dev`
  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }
  
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});

// IPC Handlers for Backend Communication

// Hash text
ipcMain.handle('hash-text', async (event, { text, algorithm, rounds, hmac, salt }) => {
  try {
    let hash;
    if (hmac && salt) {
      hash = backend.hashWithHmac(text, algorithm, salt);
    } else {
      hash = backend.hashText(text, algorithm, rounds || 1);
    }
    return { success: true, hash };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Hash file
ipcMain.handle('hash-file', async (event, { filePath, algorithm, rounds }) => {
  try {
    const hash = backend.hashFile(filePath, algorithm, rounds || 1);
    return { success: true, hash };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Hash decoded pixel data sent by the renderer (see media_hash.js)
ipcMain.handle('hash-bytes', async (event, { data, algorithm }) => {
  try {
    return { success: true, hash: backend.computeHash(data, algorithm) };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Benchmark
ipcMain.handle('benchmark', async (event, { algorithm }) => {
  try {
    const results = backend.runBenchmark(algorithm);
    return { success: true, results: results.results };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Get devices (CPU + GPUs)
ipcMain.handle('get-devices', async () => {
  try {
    return { ...await backend.getDevices(), gpuBackend: gpuBackendReady() };
  } catch (err) {
    console.error('Get devices failed:', err);
    return { cpu: { name: 'Unknown CPU', cores: 1, threads: 1 }, gpus: [] };
  }
});

// Select engine
ipcMain.handle('select-engine', async (event, engine) => {
  try {
    return backend.selectEngine(engine);
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// File hashing job: results are streamed back while it runs
let currentJob = null;

ipcMain.handle('hash-job', async (event, request) => {
  if (currentJob) return { success: false, error: 'A hashing job is already running' };
  currentJob = createJob(request, progress => {
    if (!event.sender.isDestroyed()) event.sender.send('hash-progress', progress);
  });
  try {
    return { success: true, ...await currentJob.run() };
  } catch (err) {
    return { success: false, error: err.message };
  } finally {
    currentJob = null;
  }
});

ipcMain.handle('hash-cancel', () => currentJob?.cancel());

ipcMain.handle('detect-types', (event, paths) => detectTypes(paths));

ipcMain.handle('save-csv', async (event, text) => {
  const { filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: 'hashes.csv',
    filters: [{ name: 'CSV', extensions: ['csv'] }]
  });
  if (!filePath) return { success: false };
  try {
    await fs.promises.writeFile(filePath, '\ufeff' + text, 'utf8');
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});
