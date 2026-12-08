const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const backend = require('./backend');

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
  
  // Always open DevTools for debugging
  mainWindow.webContents.openDevTools();
  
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

// Pixel hash
ipcMain.handle('pixel-hash', async (event, { imagePath, algorithm }) => {
  try {
    // For now, just hash the file content (we'll add image pixel extraction later)
    const hash = backend.hashFile(imagePath, algorithm, 1);
    return { success: true, hash };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Frame hash
ipcMain.handle('frame-hash', async (event, { videoPath, algorithm }) => {
  try {
    // Placeholder - return dummy frame hashes
    const hashes = [
      'frame0_' + backend.computeHash(Buffer.from('frame0'), algorithm),
      'frame1_' + backend.computeHash(Buffer.from('frame1'), algorithm),
      'frame2_' + backend.computeHash(Buffer.from('frame2'), algorithm),
      'frame3_' + backend.computeHash(Buffer.from('frame3'), algorithm),
      'frame4_' + backend.computeHash(Buffer.from('frame4'), algorithm)
    ];
    return { success: true, hashes };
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

// Check GPU availability
ipcMain.handle('check-gpu', async () => {
  try {
    const result = backend.checkGPU();
    return { 
      available: result.available,
      info: result.info
    };
  } catch (err) {
    return { available: false, info: 'GPU check failed' };
  }
});
