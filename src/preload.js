const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('api', {
  hashText: (data) => ipcRenderer.invoke('hash-text', data),
  hashFile: (data) => ipcRenderer.invoke('hash-file', data),
  hashJob: (data) => ipcRenderer.invoke('hash-job', data),
  cancelJob: () => ipcRenderer.invoke('hash-cancel'),
  onHashProgress: (callback) => {
    ipcRenderer.removeAllListeners('hash-progress');
    ipcRenderer.on('hash-progress', (event, progress) => callback(progress));
  },
  detectTypes: (paths) => ipcRenderer.invoke('detect-types', paths),
  statSizes: (paths) => ipcRenderer.invoke('stat-sizes', paths),
  saveCSV: (text) => ipcRenderer.invoke('save-csv', text),
  runTool: (data) => ipcRenderer.invoke('run-tool', data),
  cancelTool: () => ipcRenderer.invoke('tool-cancel'),
  ffmpegAvailable: () => ipcRenderer.invoke('ffmpeg-available'),
  saveFile: (data) => ipcRenderer.invoke('save-file', data),
  saveReport: (data) => ipcRenderer.invoke('save-report', data),
  openJSON: () => ipcRenderer.invoke('open-json'),
  hashBytes: (data) => ipcRenderer.invoke('hash-bytes', data),
  benchmark: (data) => ipcRenderer.invoke('benchmark', data),
  getDevices: () => ipcRenderer.invoke('get-devices'),
  selectEngine: (engine) => ipcRenderer.invoke('select-engine', engine),
  traceReport: () => ipcRenderer.invoke('trace-report'),
  showReport: (file) => ipcRenderer.invoke('show-report', file),
  fileMetadata: (file, full) => ipcRenderer.invoke('file-metadata', file, full),
  getMacAddress: () => ipcRenderer.invoke('get-mac-address'),
  // Newer Electron versions have no File.path; this gives the file's real path
  pathFor: webUtils ? (file) => webUtils.getPathForFile(file) : undefined
});
