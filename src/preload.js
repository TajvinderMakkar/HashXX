const { contextBridge, ipcRenderer } = require('electron');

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
  saveCSV: (text) => ipcRenderer.invoke('save-csv', text),
  hashBytes: (data) => ipcRenderer.invoke('hash-bytes', data),
  benchmark: (data) => ipcRenderer.invoke('benchmark', data),
  getDevices: () => ipcRenderer.invoke('get-devices'),
  selectEngine: (engine) => ipcRenderer.invoke('select-engine', engine)
});
