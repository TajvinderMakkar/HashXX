// Initialize app
document.addEventListener('DOMContentLoaded', () => {
  console.log('DOM Loaded - Initializing app...');
  renderDevicePanel(); // NEW: Render device selection first
  initTabs();
  initFileInputs();
  initHMACToggle();
  initEventListeners();
  initSmartUpload();
  checkGPUStatus();
  console.log('App initialized successfully');
});

// Job tracking for multi-file hashing (prevents collisions)
const jobs = new Map(); // jobId -> { file, state, element }

// Render device selection panel
async function renderDevicePanel() {
  try {
    const container = document.getElementById('deviceCards');
    container.innerHTML = '<p class="note">Detecting hardware...</p>';
    const devices = await window.api.getDevices();
    // A saved engine that no longer exists falls back to Auto
    const usable = ['auto', 'cpu', ...devices.gpus.filter(g => g.cuda && devices.gpuBackend).map(g => `cuda:${g.id}`)];
    let saved = localStorage.getItem('selectedEngine');
    if (!usable.includes(saved)) saved = 'auto';
    localStorage.setItem('selectedEngine', saved);
    
    container.innerHTML = '';
    
    // Auto option
    addDeviceCard('auto', 'Auto', 'CPU, fastest for most files', 'auto', false, saved, container);
    
    // CPU
    addDeviceCard('cpu', devices.cpu.name, `${devices.cpu.threads} Threads`, 'cpu', false, saved, container);
    
    // GPUs
    devices.gpus.forEach(gpu => {
      const id = gpu.cuda ? `cuda:${gpu.id}` : `gpu:${gpu.id}`;
      const memory = gpu.kind === 'igpu' ? 'Shared memory' : `${(gpu.vram_mb / 1024).toFixed(1)} GB VRAM`;
      const ready = gpu.cuda && devices.gpuBackend;
      const subtitle = memory + (ready ? ' • CUDA ready'
        : gpu.cuda ? ' • run build_gpu.bat to enable' : ' • hashing not supported');
      addDeviceCard(id, gpu.name, subtitle, gpu.kind, !ready, saved, container);
    });
    
    await window.api.selectEngine(saved);
    
  } catch (err) {
    console.error('Device panel render failed:', err);
    document.getElementById('deviceCards').innerHTML = '<p style="color: #ef4444;">Failed to load devices</p>';
  }
}

function addDeviceCard(value, name, subtitle, badge, disabled, selected, container) {
  const card = document.createElement('label');
  card.className = 'dev' + (disabled ? ' off' : '') + (selected === value ? ' sel' : '');
  
  card.innerHTML = `
    <input type="radio" name="eng" value="${value}" ${disabled ? 'disabled' : ''} ${selected === value ? 'checked' : ''}>
    <span class="devName">${name}</span>
    <span class="devSub">${subtitle}</span>
    <span class="badge ${badge}">${badge.toUpperCase()}</span>
  `;
  
  const radio = card.querySelector('input');
  radio.onchange = async () => {
    localStorage.setItem('selectedEngine', value);
    document.querySelectorAll('.dev').forEach(c => c.classList.remove('sel'));
    card.classList.add('sel');
    await window.api.selectEngine(value);
    console.log('Engine switched to:', value);
  };
  
  container.appendChild(card);
}


// Smart Upload functionality (NEW!)
function initSmartUpload() {
  const uploadZone = document.getElementById('uploadZone');
  const smartFileInput = document.getElementById('smartFileInput');
  
  if (!uploadZone || !smartFileInput) {
    console.error('Upload elements not found!');
    return;
  }
  
  console.log('Smart upload initialized');
  
  // Click on zone to trigger file input
  uploadZone.addEventListener('click', (e) => {
    if (e.target === uploadZone || e.target.closest('.upload-icon, h2, p')) {
      console.log('Upload zone clicked');
      smartFileInput.click();
    }
  });
  
  // Drag and drop
  uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    uploadZone.classList.add('drag-over');
  });
  
  uploadZone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    e.stopPropagation();
    uploadZone.classList.remove('drag-over');
  });
  
  uploadZone.addEventListener('drop', handleDrop);
  
  // File input change (folder support via webkitdirectory)
  smartFileInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    console.log('Files selected:', files.length);
    if (files.length === 0) return;
    assignInputPaths(files);

    // sizes come from the main process: File.size is slow for thousands of files
    const sizes = new Array(files.length).fill(-1);
    if (window.api.statSizes) {
      const STEP = 4000;
      for (let start = 0; start < files.length; start += STEP) {
        const part = await window.api.statSizes(files.slice(start, start + STEP).map(file => file.path));
        part.forEach((size, i) => sizes[start + i] = size);
      }
    }

    const detectedFiles = files.map((file, i) => {
      const detection = detectFileType(file);
      return {
        file: file,
        name: file.name,
        size: sizes[i] >= 0 ? sizes[i] : file.size,
        type: detection.type,
        icon: detection.icon,
        extension: file.name.split('.').pop().toLowerCase(),
        category: detection.category,
        path: file.webkitRelativePath || ''
      };
    });
    handleSmartUpload(detectedFiles);
  });
}

// Drop of files or folders, on the start screen or anywhere in the window
async function handleDrop(e) {
  e.preventDefault();
  e.stopPropagation();
  document.getElementById('uploadZone').classList.remove('drag-over');

  const items = e.dataTransfer.items;
  if (!items || items.length === 0) return;
  
  showLoading('Reading files and folders...');
  const topFiles = Array.from(e.dataTransfer.files);
  const entries = Array.from(items)
    .filter(item => item.kind === 'file')
    .map(item => item.webkitGetAsEntry());
  const lists = await Promise.all(entries.map(entry => entry ? readEntry(entry, '') : []));
  const allFiles = lists.flat();
  assignDropPaths(lists, topFiles, entries);
  
  hideLoading();
  
  if (allFiles.length === 0) {
    alert('No files found!');
    return;
  }
  
  console.log(`Found ${allFiles.length} files (including subfolders)`);
  
  // Detect file types
  const detectedFiles = allFiles.map(fileData => {
    const detection = detectFileType(fileData.file);
    return {
      file: fileData.file,
      name: fileData.file.name,
      size: fileData.file.size,
      type: detection.type,
      icon: detection.icon,
      extension: fileData.file.name.split('.').pop().toLowerCase(),
      category: detection.category,
      path: fileData.path,
      fullPath: fileData.fullPath
    };
  });
  
  handleSmartUpload(detectedFiles);
}

// Reads a dropped file or folder; all files of a folder are opened side by side
async function readEntry(entry, relativePath) {
  try {
    if (entry.isFile) {
      const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
      return [{ file, path: relativePath, fullPath: relativePath + file.name }];
    }
    if (entry.isDirectory) {
      const reader = entry.createReader();
      const found = [];
      // readEntries returns at most 100 at a time
      while (true) {
        const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
        if (batch.length === 0) break;
        found.push(...await Promise.all(batch.map(child => readEntry(child, relativePath + entry.name + '/'))));
      }
      return found.flat();
    }
  } catch (err) {
    console.error('Could not read', relativePath + entry.name, err);
  }
  return [];
}

// ---------- File paths ----------
// Newer Electron versions have no File.path; webUtils gives it, one call per file.
// For thousands of files that is slow, so the path of one file gives all the others.
function setPath(file, value) {
  Object.defineProperty(file, 'path', { value, configurable: true });
}
const parentOf = full => full.slice(0, Math.max(full.lastIndexOf('\\'), full.lastIndexOf('/')));
const separatorOf = full => full.includes('\\') ? '\\' : '/';

// Applies `guess` to every file, but only if it matches the real path for the first and last file
function applyGuessed(files, guess) {
  const last = files.length - 1;
  const ok = [0, last].every(i => guess(files[i], i) === window.api.pathFor(files[i]));
  files.forEach((file, i) => setPath(file, ok ? guess(file, i) : window.api.pathFor(file)));
}

function assignInputPaths(files) {
  if (!files.length || !window.api.pathFor) return;
  const first = window.api.pathFor(files[0]);
  const sep = separatorOf(first);
  const relative = files[0].webkitRelativePath;
  // with a folder, the relative path starts at the folder; otherwise all files share one directory
  const base = relative ? first.slice(0, first.length - relative.length) : parentOf(first) + sep;
  applyGuessed(files, file => base + (file.webkitRelativePath || file.name).split('/').join(sep));
}

function assignDropPaths(lists, topFiles, entries) {
  if (!window.api.pathFor) return;
  lists.forEach((list, i) => {
    if (!list.length) return;
    const top = topFiles.filter((f, k) => entries[k])[i];
    const topPath = top && window.api.pathFor(top);
    if (!topPath) return list.forEach(({ file }) => setPath(file, window.api.pathFor(file)));
    const sep = separatorOf(topPath);
    const parent = parentOf(topPath);
    applyGuessed(list.map(item => item.file), (file, k) => parent + sep + list[k].fullPath.split('/').join(sep));
  });
}

// Auto-detect file types and suggest actions
// The file browser opens at once (types from the extension); the file contents are
// checked in the background and the list updates when that finishes.
let detectToken = 0;
window.typesReady = Promise.resolve();

async function handleSmartUpload(detectedFiles) {
  if (!detectedFiles || detectedFiles.length === 0) return;

  displayDetectedFiles(detectedFiles);
  document.getElementById('uploadZone').style.display = 'none';
  document.getElementById('detectionPanel').style.display = 'block';

  const token = ++detectToken;
  window.typesReady = detectInBackground(detectedFiles, token);
}

async function detectInBackground(items, token) {
  const status = document.getElementById('typeStatus');
  const CHUNK = 1000;
  let changed = false;
  let lastRefresh = Date.now();
  try {
    for (let start = 0; start < items.length; start += CHUNK) {
      if (token !== detectToken) return;
      status.textContent = items.length > CHUNK ? `Checking file types... ${Math.floor(start / items.length * 100)}%` : '';
      changed = await applyContentTypes(items.slice(start, start + CHUNK)) || changed;
      if (changed && token === detectToken && Date.now() - lastRefresh > 1500) {
        refreshTypes();
        changed = false;
        lastRefresh = Date.now();
      }
    }
    if (changed && token === detectToken) refreshTypes();
  } finally {
    if (token === detectToken) status.textContent = '';
  }
}

const TYPE_INFO = {
  image: ['Image', '🖼️'], video: ['Video', '🎬'], audio: ['Audio', '🎵'],
  document: ['Document', '📄'], archive: ['Archive', '📦'], executable: ['Executable', '⚙️']
};

// The file's own bytes win over its extension
async function applyContentTypes(items) {
  const found = await window.api.detectTypes(items.map(item => item.file.path));
  let changed = false;
  items.forEach((item, i) => {
    const category = found[i];
    if (!category || category === item.category) return;
    // docx, xlsx, apk, jar etc. are zip files inside: keep their own type
    if (category === 'archive' && (item.category === 'document' || /^(apk|jar|epub)$/.test(item.extension))) return;
    const mismatch = item.category !== 'unknown';
    [item.type, item.icon] = TYPE_INFO[category];
    item.category = category;
    if (mismatch) item.type += ` (⚠ .${item.extension})`;
    changed = true;
  });
  return changed;
}

// Client-side file type detection
function detectFileType(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  
  // Images
  if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg', 'ico'].includes(ext)) {
    return { type: 'Image', icon: '🖼️', category: 'image' };
  }
  
  // Videos
  if (['mp4', 'avi', 'mkv', 'mov', 'wmv', 'flv', 'webm', 'm4v'].includes(ext)) {
    return { type: 'Video', icon: '🎬', category: 'video' };
  }
  
  // Audio
  if (['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'wma'].includes(ext)) {
    return { type: 'Audio', icon: '🎵', category: 'audio' };
  }
  
  // Documents
  if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt'].includes(ext)) {
    return { type: 'Document', icon: '📄', category: 'document' };
  }
  
  // Archives
  if (['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz'].includes(ext)) {
    return { type: 'Archive', icon: '📦', category: 'archive' };
  }
  
  // Text
  if (['txt', 'log', 'csv', 'json', 'xml', 'yml', 'md', 'ini', 'cfg', 'js', 'ts', 'py', 'java', 'c', 'cpp', 'h', 'html', 'css'].includes(ext)) {
    return { type: 'Text', icon: '📝', category: 'text' };
  }
  
  // Executables
  if (['exe', 'dll', 'msi', 'app', 'dmg', 'deb', 'rpm'].includes(ext)) {
    return { type: 'Executable', icon: '⚙️', category: 'executable' };
  }
  
  return { type: 'Unknown', icon: '❓', category: 'unknown' };
}


// Tab switching
function initTabs() {
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabName = btn.dataset.tab;
      
      tabBtns.forEach(b => b.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active'));
      
      btn.classList.add('active');
      document.getElementById(`${tabName}-tab`).classList.add('active');
    });
  });
}

// File input handlers
function initFileInputs() {
  const fileInput = document.getElementById('fileInput');
  const fileName = document.getElementById('fileName');
  fileInput.addEventListener('change', (e) => {
    fileName.textContent = e.target.files[0]?.name || 'No file selected';
  });

  const imageInput = document.getElementById('imageInput');
  const imageName = document.getElementById('imageName');
  imageInput.addEventListener('change', (e) => {
    imageName.textContent = e.target.files[0]?.name || 'No image selected';
  });

  const videoInput = document.getElementById('videoInput');
  const videoName = document.getElementById('videoName');
  videoInput.addEventListener('change', (e) => {
    videoName.textContent = e.target.files[0]?.name || 'No video selected';
  });
}

// HMAC toggle
function initHMACToggle() {
  const hmacCheck = document.getElementById('hmacCheck');
  const saltGroup = document.getElementById('saltGroup');
  
  hmacCheck.addEventListener('change', (e) => {
    saltGroup.style.display = e.target.checked ? 'block' : 'none';
  });
}

// Event listeners for all hash buttons
function initEventListeners() {
  document.getElementById('hashTextBtn').addEventListener('click', hashText);
  document.getElementById('hashFileBtn').addEventListener('click', hashFile);
  document.getElementById('pixelHashBtn').addEventListener('click', hashPixel);
  document.getElementById('frameHashBtn').addEventListener('click', hashFrame);
  document.getElementById('benchmarkBtn').addEventListener('click', runBenchmark);
}

// Hash text function
async function hashText() {
  const input = document.getElementById('textInput').value;
  const algorithm = document.getElementById('textAlgo').value;
  const rounds = parseInt(document.getElementById('textRounds').value);
  const hmacEnabled = document.getElementById('hmacCheck').checked;
  const salt = document.getElementById('saltInput').value;
  
  if (!input) {
    alert('Please enter text to hash');
    return;
  }
  
  showLoading('Hashing text...');
  
  try {
    const result = await window.api.hashText({
      text: input,
      algorithm,
      rounds,
      hmac: hmacEnabled ? salt : null
    });
    
    document.getElementById('textOutput').value = result.hash;
    hideLoading();
  } catch (err) {
    hideLoading();
    alert('Error: ' + (err.error || err.message));
  }
}

// Hash file function
async function hashFile() {
  const fileInput = document.getElementById('fileInput');
  const algorithm = document.getElementById('fileAlgo').value;
  const rounds = parseInt(document.getElementById('fileRounds').value);
  
  if (!fileInput.files[0]) {
    alert('Please select a file');
    return;
  }
  
  showLoading('Hashing file...');
  
  try {
    const result = await window.api.hashFile({
      filePath: fileInput.files[0].path,
      algorithm,
      rounds
    });
    
    document.getElementById('fileOutput').value = result.hash;
    hideLoading();
  } catch (err) {
    hideLoading();
    alert('Error: ' + (err.error || err.message));
  }
}

// Hash pixel (image)
async function hashPixel() {
  const imageInput = document.getElementById('imageInput');
  
  if (!imageInput.files[0]) {
    alert('Please select an image');
    return;
  }
  
  showLoading('Hashing image pixels...');
  
  try {
    const result = await window.api.hashImage({
      imagePath: imageInput.files[0].path
    });
    
    document.getElementById('imageOutput').value = result.hash;
    hideLoading();
  } catch (err) {
    hideLoading();
    alert('Error: ' + (err.error || err.message));
  }
}

// Hash frame (video)
async function hashFrame() {
  const videoInput = document.getElementById('videoInput');
  
  if (!videoInput.files[0]) {
    alert('Please select a video');
    return;
  }
  
  showLoading('Extracting video frames...');
  
  try {
    const result = await window.api.hashVideo({
      videoPath: videoInput.files[0].path
    });
    
    document.getElementById('videoOutput').value = result.frames.join('\n');
    hideLoading();
  } catch (err) {
    hideLoading();
    alert('Error: ' + (err.error || err.message));
  }
}

// Run benchmark
async function runBenchmark() {
  const size = parseInt(document.getElementById('benchSize').value);
  
  showLoading('Running benchmark...');
  
  try {
    const result = await window.api.runBenchmark({ size });
    
    document.getElementById('benchResult').innerHTML = `
      <div style="color: #4ade80;">
        <h3>Benchmark Results:</h3>
        <p>Time: ${result.time}ms</p>
        <p>Speed: ${result.speed} MB/s</p>
      </div>
    `;
    hideLoading();
  } catch (err) {
    hideLoading();
    alert('Error: ' + (err.error || err.message));
  }
}


// Header GPU status, from the same detection as the device cards
async function checkGPUStatus() {
  const statusEl = document.getElementById('gpuText');
  const dotEl = document.querySelector('.status-dot');
  try {
    const { gpus } = await window.api.getDevices();
    const gpu = gpus.find(g => g.cuda) || gpus.find(g => g.kind === 'dgpu') || gpus[0];
    statusEl.textContent = gpu ? `${gpu.name} (optional boost)` : 'CPU mode (no GPU needed)';
    dotEl.style.background = gpu ? '#34d399' : '#f59e0b';
  } catch (err) {
    console.error('GPU check failed:', err);
    statusEl.textContent = 'CPU mode';
    dotEl.style.background = '#ef4444';
  }
}



// Utility functions
function showLoading(message) {
  document.getElementById('loadingOverlay').style.display = 'flex';
  document.getElementById('loadingText').textContent = message;
}

function hideLoading() {
  document.getElementById('loadingOverlay').style.display = 'none';
}

function copyToClipboard(elementId) {
  const text = document.getElementById(elementId).textContent;
  navigator.clipboard.writeText(text).then(() => {
    toast('Copied to clipboard');
  }).catch(err => {
    console.error('Copy failed:', err);
  });
}

