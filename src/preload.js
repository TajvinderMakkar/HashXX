const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('api', {
  hashText: (data) => ipcRenderer.invoke('hash-text', data),
  hashFile: (data) => ipcRenderer.invoke('hash-file', data),
  pixelHash: (data) => ipcRenderer.invoke('pixel-hash', data),
  frameHash: (data) => ipcRenderer.invoke('frame-hash', data),
  benchmark: (data) => ipcRenderer.invoke('benchmark', data),
  checkGPU: () => ipcRenderer.invoke('check-gpu')
});
