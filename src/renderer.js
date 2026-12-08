// Initialize app
document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initFileInputs();
  initHMACToggle();
  initEventListeners();
  initSmartUpload();
  checkGPUStatus();
});

// Smart Upload functionality (NEW!)
function initSmartUpload() {
  const uploadZone = document.getElementById('uploadZone');
  const smartFileInput = document.getElementById('smartFileInput');
  
  if (!uploadZone || !smartFileInput) {
    console.error('Upload elements not found!');
    return;
  }
  
  // Prevent default click on zone itself
  uploadZone.addEventListener('click', (e) => {
    // Only trigger if not clicking on button
    if (e.target === uploadZone || e.target.closest('.upload-icon, h2, p')) {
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
  
  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    uploadZone.classList.remove('drag-over');
    
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      handleSmartUpload(files);
    }
  });
  
  // File input change
  smartFileInput.addEventListener('change', (e) => {
    const files = Array.from(e.target.files);
    if (files.length > 0) {
      handleSmartUpload(files);
    }
  });
}

// Auto-detect file types and suggest actions
async function handleSmartUpload(files) {
  if (files.length === 0) return;
  
  console.log('handleSmartUpload called with', files.length, 'files');
  showLoading('Analyzing files...');
  
  // Detect file types
  const detectedFiles = files.map(file => {
    const detection = detectFileType(file);
    return {
      file,
      name: file.name,
      size: file.size,
      type: detection.type,
      icon: detection.icon,
      extension: file.name.split('.').pop().toLowerCase(),
      category: detection.category
    };
  });
  
  console.log('Detected files:', detectedFiles);
  hideLoading();
  
  // Show detection results
  console.log('Calling displayDetectedFiles...');
  displayDetectedFiles(detectedFiles);
  
  // Suggest actions based on what was detected
  console.log('Calling suggestActions...');
  suggestActions(detectedFiles);
  
  // Hide upload zone, show detection panel
  console.log('Switching views...');
  document.getElementById('uploadZone').style.display = 'none';
  document.getElementById('detectionPanel').style.display = 'block';
  console.log('View switched successfully');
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
  if (['txt', 'log', 'csv', 'json', 'xml', 'yml', 'md', 'ini', 'cfg'].includes(ext)) {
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


// Check GPU status
async function checkGPUStatus() {
  try {
    const result = await window.api.checkGPU();
    const statusEl = document.getElementById('gpuText');
    const dotEl = document.querySelector('.status-dot');
    
    if (result.available) {
      statusEl.textContent = '✓ GPU Available';
      dotEl.style.background = '#4ade80';
    } else {
      statusEl.textContent = '✗ GPU Not Available';
      dotEl.style.background = '#ef4444';
    }
  } catch (err) {
    console.error('GPU check failed:', err);
  }
}

// Hash file
async function hashFile() {
  const fileInput = document.getElementById('fileInput');
  const file = fileInput.files[0];
  
  if (!file) {
    alert('Please select a file');
    return;
  }

  const algorithm = document.getElementById('fileAlgo').value;
  const rounds = parseInt(document.getElementById('fileRounds').value);

  showLoading('Hashing file...');

  try {
    const result = await window.api.hashFile({
      filePath: file.path,
      algorithm,
      rounds
    });

    hideLoading();
    document.getElementById('fileResult').style.display = 'block';
    document.getElementById('fileHash').textContent = result.hash;
  } catch (err) {
    hideLoading();
    alert('Error: ' + err.error);
  }
}

// Hash pixel
async function hashPixel() {
  const imageInput = document.getElementById('imageInput');
  const file = imageInput.files[0];
  
  if (!file) {
    alert('Please select an image');
    return;
  }

  const algorithm = document.getElementById('pixelAlgo').value;

  showLoading('Hashing image pixels...');

  try {
    const result = await window.api.pixelHash({
      imagePath: file.path,
      algorithm
    });

    hideLoading();
    document.getElementById('pixelResult').style.display = 'block';
    document.getElementById('pixelHash').textContent = result.hash;
  } catch (err) {
    hideLoading();
    alert('Error: ' + err.error);
  }
}

// Hash video frames
async function hashFrame() {
  const videoInput = document.getElementById('videoInput');
  const file = videoInput.files[0];
  
  if (!file) {
    alert('Please select a video');
    return;
  }

  const algorithm = document.getElementById('frameAlgo').value;

  showLoading('Extracting and hashing video frames...');

  try {
    const result = await window.api.frameHash({
      videoPath: file.path,
      algorithm
    });

    hideLoading();
    const frameHashesEl = document.getElementById('frameHashes');
    frameHashesEl.innerHTML = result.hashes.map((hash, idx) => 
      `<div class="hash-output">Frame ${idx + 1}: ${hash}</div>`
    ).join('');
    document.getElementById('frameResult').style.display = 'block';
  } catch (err) {
    hideLoading();
    alert('Error: ' + err.error);
  }
}

// Run benchmark
async function runBenchmark() {
  const algorithm = document.getElementById('benchAlgo').value;

  showLoading('Running benchmark...');

  try {
    const result = await window.api.benchmark({
      algorithm
    });

    hideLoading();
    document.getElementById('benchResult').style.display = 'block';
    document.getElementById('benchOutput').textContent = result.results;
  } catch (err) {
    hideLoading();
    alert('Error: ' + err.error);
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
    alert('Copied to clipboard!');
  }).catch(err => {
    console.error('Copy failed:', err);
  });
}

