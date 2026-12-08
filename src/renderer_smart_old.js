// Smart Upload Module - Auto-detect and suggest 25+ actions

// Display detected files with detailed info
function displayDetectedFiles(detectedFiles) {
  const container = document.getElementById('detectedFiles');
  container.innerHTML = '';
  
  detectedFiles.forEach(item => {
    const fileItem = document.createElement('div');
    fileItem.className = 'detected-file-item';
    
    const sizeKB = (item.size / 1024).toFixed(2);
    const sizeMB = (item.size / 1024 / 1024).toFixed(2);
    const sizeDisplay = item.size > 1024 * 1024 ? `${sizeMB} MB` : `${sizeKB} KB`;
    
    // Type detection badge with mismatch warning
    const typeBadge = `<span class="file-type-badge type-${item.category}">${item.type}</span>`;
    
    fileItem.innerHTML = `
      <div class="file-type-icon">${item.icon}</div>
      <div class="file-details">
        <div class="file-name">${item.name}</div>
        <div class="file-meta">
          <span>📏 ${sizeDisplay}</span>
          <span>📎 .${item.extension}</span>
          ${item.path ? `<span>📁 ${item.path}</span>` : ''}
        </div>
        ${typeBadge}
      </div>
    `;
    
    container.appendChild(fileItem);
  });
}

// Recursive folder reader using FileSystem API
async function readEntry(entry, relativePath, fileList) {
  if (entry.isFile) {
    return new Promise((resolve, reject) => {
      entry.file(file => {
        fileList.push({
          file: file,
          name: file.name,
          size: file.size,
          path: relativePath,
          fullPath: relativePath + file.name
        });
        resolve();
      }, reject);
    });
  } else if (entry.isDirectory) {
    const reader = entry.createReader();
    let allEntries = [];
    
    // Read all entries (might need multiple reads for large folders)
    const readBatch = () => {
      return new Promise((resolve, reject) => {
        reader.readEntries(entries => {
          if (entries.length > 0) {
            allEntries = allEntries.concat(entries);
            readBatch().then(resolve).catch(reject);
          } else {
            resolve();
          }
        }, reject);
      });
    };
    
    await readBatch();
    
    // Process all entries recursively
    for (const childEntry of allEntries) {
      await readEntry(childEntry, relativePath + entry.name + '/', fileList);
    }
  }
}

// Enhanced drop handler with folder support
async function handleDrop(e, uploadZone) {
  e.preventDefault();
  e.stopPropagation();
  uploadZone.classList.remove('drag-over');
  
  const items = e.dataTransfer.items;
  if (!items) return;
  
  showLoading('Reading files and folders...');
  const allFiles = [];
  
  // Process each dropped item
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === 'file') {
      const entry = item.webkitGetAsEntry();
      if (entry) {
        await readEntry(entry, '', allFiles);
      }
    }
  }
  
  hideLoading();
  
  if (allFiles.length === 0) {
    alert('No files found!');
    return;
  }
  
  console.log(`Found ${allFiles.length} files (including subfolders)`);
  handleSmartUpload(allFiles.map(f => f.file), allFiles);
}

// Get ALL available features based on file categories (25+ features)
function suggestActions(detectedFiles) {
  const container = document.getElementById('suggestedActions');
  container.innerHTML = '<h3>💡 Available Operations (Choose what to do):</h3>';
  
  const categories = {
    image: detectedFiles.filter(f => f.category === 'image').length,
    video: detectedFiles.filter(f => f.category === 'video').length,
    document: detectedFiles.filter(f => f.category === 'document').length,
    archive: detectedFiles.filter(f => f.category === 'archive').length,
    any: detectedFiles.length
  };
  
  // Create feature sections
  const sections = [];
  
  // === BASIC HASHING (All Files) ===
  sections.push({
    title: '🔐 Basic Hashing',
    features: [
      { id: 'hash-md5', name: 'MD5 Hash', desc: 'Fast 128-bit hash' },
      { id: 'hash-sha1', name: 'SHA-1 Hash', desc: '160-bit hash' },
      { id: 'hash-sha256', name: 'SHA-256 Hash', desc: 'Standard 256-bit (Recommended)' },
      { id: 'hash-sha3', name: 'SHA3-256 Hash', desc: 'Latest standard' },
      { id: 'hash-all-algos', name: 'All Algorithms', desc: 'Generate all hashes at once' }
    ]
  });
  
  // === ADVANCED HASHING ===
  sections.push({
    title: '⚡ Advanced Hashing',
    features: [
      { id: 'hash-rounds-100', name: '100 Rounds Hash', desc: 'Extra secure repeated hashing' },
      { id: 'hash-rounds-1000', name: '1000 Rounds Hash', desc: 'Password-strength hashing' },
      { id: 'hash-hmac', name: 'HMAC with Salt', desc: 'Keyed hash authentication' },
      { id: 'hash-merkle', name: 'Merkle Tree', desc: 'Generate merkle tree for files' }
    ]
  });
  
  // === IMAGE SPECIFIC ===
  if (categories.image > 0) {
    sections.push({
      title: `🖼️ Image Operations (${categories.image} files)`,
      features: [
        { id: 'pixel-hash', name: 'Pixel Data Hash', desc: 'Hash actual RGBA pixels' },
        { id: 'perceptual-hash', name: 'Perceptual Hash', desc: 'Similar images detection' },
        { id: 'image-metadata', name: 'Extract Metadata', desc: 'EXIF, resolution, format' },
        { id: 'duplicate-images', name: 'Find Duplicates', desc: 'Detect identical images' }
      ]
    });
  }
  
  // === VIDEO SPECIFIC ===
  if (categories.video > 0) {
    sections.push({
      title: `🎬 Video Operations (${categories.video} files)`,
      features: [
        { id: 'frame-hash-5', name: 'Hash 5 Frames', desc: 'Sample key frames' },
        { id: 'frame-hash-all', name: 'Hash All Frames', desc: 'Complete analysis' },
        { id: 'video-metadata', name: 'Video Metadata', desc: 'Duration, codec, resolution' },
        { id: 'video-fingerprint', name: 'Video Fingerprint', desc: 'Unique signature' }
      ]
    });
  }
  
  // === DOCUMENT SPECIFIC ===
  if (categories.document > 0) {
    sections.push({
      title: `📄 Document Operations (${categories.document} files)`,
      features: [
        { id: 'doc-text-extract', name: 'Extract Text', desc: 'Text content extraction' },
        { id: 'doc-metadata', name: 'Metadata', desc: 'Author, dates, properties' },
        { id: 'doc-hash-pages', name: 'Hash Per Page', desc: 'Individual page hashes' }
      ]
    });
  }
  
  // === ARCHIVE SPECIFIC ===
  if (categories.archive > 0) {
    sections.push({
      title: `📦 Archive Operations (${categories.archive} files)`,
      features: [
        { id: 'archive-list', name: 'List Contents', desc: 'Show files inside' },
        { id: 'archive-hash-each', name: 'Hash Each File', desc: 'Hash all contained files' },
        { id: 'archive-verify', name: 'Verify Integrity', desc: 'Check archive' }
      ]
    });
  }
  
  // === ANALYSIS ===
  sections.push({
    title: '🔍 Analysis & Comparison',
    features: [
      { id: 'compare-files', name: 'Compare Files', desc: 'Find differences' },
      { id: 'duplicate-detect', name: 'Duplicate Detection', desc: 'Find identical files' },
      { id: 'file-signature', name: 'File Signature', desc: 'Verify by magic bytes' },
      { id: 'entropy-analysis', name: 'Entropy Analysis', desc: 'Randomness measure' }
    ]
  });
  
  // === EXPORT ===
  sections.push({
    title: '📊 Export & Reports',
    features: [
      { id: 'export-csv', name: 'Export CSV', desc: 'Spreadsheet format' },
      { id: 'export-json', name: 'Export JSON', desc: 'Data format' },
      { id: 'export-report', name: 'Generate Report', desc: 'Full PDF/HTML report' },
      { id: 'chain-audit', name: 'Audit Chain', desc: 'Blockchain-style verify' }
    ]
  });
  
  // Render sections
  sections.forEach(section => {
    const sectionDiv = document.createElement('div');
    sectionDiv.className = 'feature-section';
    sectionDiv.innerHTML = `<h4 style="color: #667eea; margin: 20px 0 10px 0;">${section.title}</h4>`;
    
    const grid = document.createElement('div');
    grid.className = 'feature-grid';
    
    section.features.forEach(feature => {
      const card = document.createElement('div');
      card.className = 'feature-card';
      card.onclick = () => executeAction(feature.id, detectedFiles);
      card.innerHTML = `
        <div class="feature-name">${feature.name}</div>
        <div class="feature-desc">${feature.desc}</div>
      `;
      grid.appendChild(card);
    });
    
    sectionDiv.appendChild(grid);
    container.appendChild(sectionDiv);
  });
  
  // Reset button
  const resetBtn = document.createElement('button');
  resetBtn.className = 'btn btn-secondary';
  resetBtn.style.marginTop = '20px';
  resetBtn.textContent = '↩️ Upload Different Files';
  resetBtn.onclick = resetUpload;
  container.appendChild(resetBtn);
  
  window.uploadedFiles = detectedFiles;
}




// Execute actions
async function executeAction(actionId, files) {
  const uploadedFiles = files || window.uploadedFiles;
  if (!uploadedFiles) return;
  
  showLoading(`Executing: ${actionId}...`);
  
  try {
    switch(actionId) {
      case 'hash-md5':
        await hashAllFiles(uploadedFiles, 'md5', 1);
        break;
      case 'hash-sha1':
        await hashAllFiles(uploadedFiles, 'sha1', 1);
        break;
      case 'hash-sha256':
        await hashAllFiles(uploadedFiles, 'sha256', 1);
        break;
      case 'hash-sha3':
        await hashAllFiles(uploadedFiles, 'sha3', 1);
        break;
      case 'hash-all-algos':
        await hashAllAlgorithms(uploadedFiles);
        break;
      case 'hash-rounds-100':
        await hashAllFiles(uploadedFiles, 'sha256', 100);
        break;
      case 'hash-rounds-1000':
        await hashAllFiles(uploadedFiles, 'sha256', 1000);
        break;
      case 'pixel-hash':
        await pixelHashImages(uploadedFiles.filter(f => f.category === 'image'));
        break;
      case 'frame-hash-5':
        await frameHashVideos(uploadedFiles.filter(f => f.category === 'video'));
        break;
      case 'export-csv':
        await exportToCSV(uploadedFiles);
        break;
      default:
        alert('Feature coming soon: ' + actionId);
        hideLoading();
    }
  } catch (err) {
    hideLoading();
    alert('Error: ' + err.message);
  }
}

// Hash all files with job tracking (prevents collisions on same file multiple times)
async function hashAllFiles(files, algorithm, rounds) {
  const results = [];
  
  for (let i = 0; i < files.length; i++) {
    const jobId = crypto.randomUUID ? crypto.randomUUID() : `job_${Date.now()}_${i}`;
    
    try {
      // Check if file has path property (from drag/drop) or use webkitRelativePath
      const filePath = files[i].file ? files[i].file.path : files[i].path;
      
      if (!filePath) {
        results.push({ 
          name: files[i].name || files[i].file?.name, 
          error: 'No file path available', 
          success: false,
          jobId 
        });
        continue;
      }
      
      const result = await window.api.hashFile({
        filePath: filePath,
        algorithm,
        rounds
      });
      
      results.push({ 
        name: files[i].name || files[i].file?.name, 
        hash: result.hash, 
        algorithm: algorithm.toUpperCase(), 
        success: true,
        jobId,
        path: files[i].path || files[i].fullPath
      });
      
      document.getElementById('loadingText').textContent = `Hashing... ${i + 1}/${files.length}`;
    } catch (err) {
      results.push({ 
        name: files[i].name || files[i].file?.name, 
        error: err.error || err.message || 'Error', 
        success: false,
        jobId 
      });
    }
  }
  
  hideLoading();
  displayHashResults(results);
}

// All algorithms
async function hashAllAlgorithms(files) {
  const results = [];
  const algorithms = ['md5', 'sha1', 'sha256', 'sha3'];
  
  for (let i = 0; i < files.length; i++) {
    const fileResults = { name: files[i].name, hashes: {} };
    for (const algo of algorithms) {
      try {
        const result = await window.api.hashFile({
          filePath: files[i].file.path,
          algorithm: algo,
          rounds: 1
        });
        fileResults.hashes[algo.toUpperCase()] = result.hash;
      } catch (err) {
        fileResults.hashes[algo.toUpperCase()] = 'ERROR';
      }
    }
    results.push(fileResults);
    document.getElementById('loadingText').textContent = `Processing... ${i + 1}/${files.length}`;
  }
  hideLoading();
  displayMultiAlgoResults(results);
}

// Pixel hash images
async function pixelHashImages(images) {
  const results = [];
  for (let i = 0; i < images.length; i++) {
    try {
      const result = await window.api.pixelHash({
        imagePath: images[i].file.path,
        algorithm: 'sha256'
      });
      results.push({ name: images[i].name, hash: result.hash, success: true });
    } catch (err) {
      results.push({ name: images[i].name, error: err.error, success: false });
    }
  }
  hideLoading();
  displayHashResults(results);
}

// Frame hash videos
async function frameHashVideos(videos) {
  const results = [];
  for (let i = 0; i < videos.length; i++) {
    try {
      const result = await window.api.frameHash({
        videoPath: videos[i].file.path,
        algorithm: 'sha256'
      });
      results.push({ name: videos[i].name, frames: result.hashes, success: true });
    } catch (err) {
      results.push({ name: videos[i].name, error: err.error, success: false });
    }
  }
  hideLoading();
  displayFrameResults(results);
}

// Export to CSV
async function exportToCSV(files) {
  hideLoading();
  alert('CSV Export feature coming soon!');
}



// Display hash results
function displayHashResults(results) {
  const container = document.getElementById('detectedFiles');
  container.innerHTML = '<h3 style="color: #4ade80;">✅ Hash Results:</h3>';
  
  results.forEach(r => {
    const item = document.createElement('div');
    item.className = 'detected-file-item';
    
    if (r.success) {
      item.innerHTML = `
        <div class="file-type-icon">✅</div>
        <div class="file-details">
          <div class="file-name">${r.name}</div>
          ${r.algorithm ? `<div style="color: #667eea; margin: 5px 0;">${r.algorithm}</div>` : ''}
          <div class="hash-output" style="margin-top: 10px; word-break: break-all;">${r.hash}</div>
          <button class="btn btn-secondary btn-sm" style="margin-top: 10px;" 
                  onclick="navigator.clipboard.writeText('${r.hash}').then(() => alert('Copied!'))">
            📋 Copy Hash
          </button>
        </div>
      `;
    } else {
      item.innerHTML = `
        <div class="file-type-icon">❌</div>
        <div class="file-details">
          <div class="file-name">${r.name}</div>
          <div style="color: #ef4444;">Error: ${r.error}</div>
        </div>
      `;
    }
    container.appendChild(item);
  });
}

// Display multi-algo results
function displayMultiAlgoResults(results) {
  const container = document.getElementById('detectedFiles');
  container.innerHTML = '<h3 style="color: #4ade80;">✅ Multi-Algorithm Results:</h3>';
  
  results.forEach(r => {
    const item = document.createElement('div');
    item.className = 'detected-file-item';
    item.style.marginBottom = '20px';
    
    let hashesHTML = '';
    for (const [algo, hash] of Object.entries(r.hashes)) {
      hashesHTML += `
        <div style="margin: 10px 0; padding: 10px; background: rgba(102, 126, 234, 0.1); border-radius: 5px;">
          <div style="color: #667eea; font-weight: bold;">${algo}</div>
          <div style="word-break: break-all; margin: 5px 0;">${hash}</div>
          <button class="btn btn-secondary btn-sm" onclick="navigator.clipboard.writeText('${hash}').then(() => alert('Copied!'))">
            📋 Copy
          </button>
        </div>
      `;
    }
    
    item.innerHTML = `
      <div class="file-type-icon">🔐</div>
      <div class="file-details">
        <div class="file-name">${r.name}</div>
        ${hashesHTML}
      </div>
    `;
    container.appendChild(item);
  });
}

// Display frame results
function displayFrameResults(results) {
  const container = document.getElementById('detectedFiles');
  container.innerHTML = '<h3 style="color: #4ade80;">✅ Video Frame Hashes:</h3>';
  
  results.forEach(r => {
    const item = document.createElement('div');
    item.className = 'detected-file-item';
    
    if (r.success) {
      let framesHTML = r.frames.map((hash, idx) => `
        <div style="margin: 5px 0;">
          <strong>Frame ${idx + 1}:</strong> ${hash}
        </div>
      `).join('');
      
      item.innerHTML = `
        <div class="file-type-icon">🎬</div>
        <div class="file-details">
          <div class="file-name">${r.name}</div>
          <div style="margin-top: 10px;">${framesHTML}</div>
        </div>
      `;
    } else {
      item.innerHTML = `
        <div class="file-type-icon">❌</div>
        <div class="file-details">
          <div class="file-name">${r.name}</div>
          <div style="color: #ef4444;">Error: ${r.error}</div>
        </div>
      `;
    }
    container.appendChild(item);
  });
}

// Reset
function resetUpload() {
  document.getElementById('uploadZone').style.display = 'block';
  document.getElementById('detectionPanel').style.display = 'none';
  document.getElementById('smartFileInput').value = '';
  window.uploadedFiles = null;
}
