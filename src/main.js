const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const backend = require('./backend');
const { createJob, gpuBackendReady } = require('./hash_engine');
const { detectTypes } = require('./detect');
const { runTool } = require('./tools');
const { ffmpegAvailable } = require('./media_meta');
const { reportHTML, writePDF } = require('./report');

// A closed console (app started from a shortcut, or its output pipe closed) must not crash the app
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#1a1a1a',
    show: !process.env.HASHER_HEADLESS, // tests run with no visible window
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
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

// File sizes for a whole folder at once; the browser's File.size is slow for thousands of files
ipcMain.handle('stat-sizes', async (event, paths) => {
  const sizes = new Array(paths.length).fill(-1);
  let next = 0;
  await Promise.all(Array.from({ length: 64 }, async () => {
    while (next < paths.length) {
      const i = next++;
      try { sizes[i] = (await fs.promises.stat(paths[i])).size; } catch (err) { /* the File object is used instead */ }
    }
  }));
  return sizes;
});

ipcMain.handle('save-csv', async (event, { text, name = 'hashes' }) => {
  const { filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: `${name}.csv`,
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

// Document, archive, media and analysis tools, one file per call
let toolAbort = null;

ipcMain.handle('run-tool', async (event, { tool, path: file, options }) => {
  toolAbort = new AbortController();
  const result = await runTool(tool, file, options, toolAbort.signal);
  // the full text is kept here; the screen only gets a preview
  if (result.fullText !== undefined) {
    result.textId = extractedTexts.push(result.fullText) - 1;
    delete result.fullText;
  }
  return result;
});
const extractedTexts = [];

ipcMain.handle('tool-cancel', () => toolAbort?.abort());
ipcMain.handle('ffmpeg-available', () => ffmpegAvailable());

async function saveAs(defaultName, extension, write) {
  const { filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: defaultName,
    filters: [{ name: extension.toUpperCase(), extensions: [extension] }]
  });
  if (!filePath) return { success: false };
  try {
    await write(filePath);
    return { success: true, path: filePath };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

ipcMain.handle('save-file', (event, { defaultName, extension, content, textId }) =>
  saveAs(defaultName, extension, target =>
    fs.promises.writeFile(target, textId === undefined ? content : extractedTexts[textId], 'utf8')));

ipcMain.handle('save-report', (event, { format, files, merkleRoot }) =>
  saveAs(`hash-report.${format}`, format, target => {
    const html = reportHTML({ files, merkleRoot });
    return format === 'pdf' ? writePDF(BrowserWindow, html, target) : fs.promises.writeFile(target, html, 'utf8');
  }));

ipcMain.handle('open-json', async () => {
  const { filePaths } = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (!filePaths?.length) return { success: false };
  try {
    return { success: true, data: JSON.parse(await fs.promises.readFile(filePaths[0], 'utf8')) };
  } catch (err) {
    return { success: false, error: err.message };
  }
});
