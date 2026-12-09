// Smart Upload Module - Auto-detect and suggest 25+ actions

// File browser state
let allItems = [];
let selected = new Set(); // indexes into allItems
let rootFolder = null;
let currentFolder = null;
let rowLimit = 500;

const escapeHTML = value => String(value).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function formatSize(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

// Turn the flat file list into a folder tree
function buildTree(items) {
  const makeFolder = (name, parent) => ({ name, parent, folders: new Map(), files: [], ids: [], size: 0 });
  const root = makeFolder('All files', null);

  items.forEach((item, id) => {
    const parts = (item.fullPath || item.path || item.name).split('/').filter(Boolean);
    let folder = root;
    folder.ids.push(id);
    folder.size += item.size;

    parts.slice(0, -1).forEach(part => {
      if (!folder.folders.has(part)) folder.folders.set(part, makeFolder(part, folder));
      folder = folder.folders.get(part);
      folder.ids.push(id);
      folder.size += item.size;
    });
    folder.files.push(id);
  });

  return root;
}

// Entry point after an upload
function displayDetectedFiles(detectedFiles) {
  allItems = detectedFiles;
  selected = new Set();
  rootFolder = buildTree(detectedFiles);

  // A single uploaded folder opens straight away
  currentFolder = rootFolder.folders.size === 1 && rootFolder.files.length === 0
    ? [...rootFolder.folders.values()][0]
    : rootFolder;

  document.getElementById('resultsPanel').style.display = 'none';
  renderBrowser();
  suggestActions();
}

function renderBrowser() {
  const crumbs = document.getElementById('breadcrumbs');
  crumbs.innerHTML = '';
  const trail = [];
  for (let f = currentFolder; f; f = f.parent) trail.unshift(f);
  trail.forEach((folder, i) => {
    if (i > 0) crumbs.append(' / ');
    const link = document.createElement('button');
    link.className = 'crumb';
    link.textContent = folder.name;
    link.onclick = () => openFolder(folder);
    crumbs.appendChild(link);
  });

  const list = document.getElementById('detectedFiles');
  list.innerHTML = '';

  const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true });

  const folders = [...currentFolder.folders.values()].sort((a, b) => byName(a.name, b.name));
  folders.slice(0, rowLimit)
    .forEach(folder => {
      const count = folder.ids.length;
      const row = makeRow('📁', folder.name,
        `${count} file${count === 1 ? '' : 's'} • ${formatSize(folder.size)}`, folder.ids);
      const open = document.createElement('button');
      open.className = 'open-btn';
      open.textContent = 'Open ›';
      open.onclick = e => { e.preventDefault(); openFolder(folder); };
      row.appendChild(open);
      list.appendChild(row);
    });

  currentFolder.files
    .slice()
    .sort((a, b) => byName(allItems[a].name, allItems[b].name))
    .slice(0, Math.max(0, rowLimit - folders.length))
    .forEach(id => {
      const item = allItems[id];
      const row = makeRow(item.icon, item.name, `${item.type} • ${formatSize(item.size)}`, [id]);
      list.appendChild(row);
    });

  const hidden = folders.length + currentFolder.files.length - rowLimit;
  if (hidden > 0) {
    const more = document.createElement('button');
    more.className = 'btn btn-secondary show-more';
    more.textContent = `Show more (${hidden} hidden)`;
    more.onclick = () => { rowLimit += 500; renderBrowser(); };
    list.appendChild(more);
  }

  updateSelection();
}

// One card with a checkbox; `ids` are the files that checkbox controls
function makeRow(icon, name, meta, ids) {
  const row = document.createElement('label');
  row.className = 'item';
  row.title = name;
  row.innerHTML = `
    <input type="checkbox">
    <span class="item-icon">${icon}</span>
    <span class="item-text">
      <span class="item-name">${escapeHTML(name)}</span>
      <span class="item-meta">${escapeHTML(meta)}</span>
    </span>
  `;
  const box = row.querySelector('input');
  box.ids = ids;
  box.onchange = () => setSelected(ids, box.checked);
  return row;
}

function openFolder(folder) {
  currentFolder = folder;
  rowLimit = 500;
  renderBrowser();
}

function setSelected(ids, checked) {
  ids.forEach(id => checked ? selected.add(id) : selected.delete(id));
  updateSelection();
  suggestActions();
}

// Sync checkboxes and counters with the selection
function updateSelection() {
  document.querySelectorAll('#detectedFiles input[type="checkbox"]').forEach(box => {
    const count = box.ids.filter(id => selected.has(id)).length;
    box.checked = count === box.ids.length;
    box.indeterminate = count > 0 && count < box.ids.length;
    box.closest('.item').classList.toggle('selected', count > 0);
  });

  const size = [...selected].reduce((sum, id) => sum + allItems[id].size, 0);
  document.getElementById('selectionInfo').textContent =
    `${selected.size} of ${allItems.length} files selected` + (selected.size ? ` • ${formatSize(size)}` : '');
}

// "Select all" and "Clear" act on the folder being viewed
function selectAllHere() { setSelected(currentFolder.ids, true); }
function clearSelection() { setSelected([...selected], false); }

// Get ALL available features based on file categories (25+ features)
let hasFFmpeg = false;
window.api.ffmpegAvailable().then(found => hasFFmpeg = found);

function suggestActions() {
  const container = document.getElementById('suggestedActions');
  const detectedFiles = [...selected].sort((a, b) => a - b).map(id => allItems[id]);

  if (detectedFiles.length === 0) {
    container.innerHTML = '<p class="empty-hint">☑️ Hash karne ke liye upar files ya folders select karo</p>';
    return;
  }
  container.innerHTML = `<h3>Selected ${detectedFiles.length} file(s) par kya karna hai?</h3>`;
  
  const categories = {
    image: detectedFiles.filter(f => f.category === 'image').length,
    video: detectedFiles.filter(f => f.category === 'video').length,
    document: detectedFiles.filter(f => f.category === 'document' || f.category === 'text').length,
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
      { id: 'hash-all-algos', name: 'All Algorithms', desc: 'Generate all hashes at once' },
      { id: 'hash-multi', name: 'Choose Algorithms', desc: 'Tick any mix of MD5, SHA-1, SHA-256, SHA3' }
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
      { id: 'export-json', name: 'Export JSON', desc: 'Data format' },
      { id: 'export-report', name: 'Generate Report', desc: 'Full PDF/HTML report' },
      { id: 'chain-audit', name: 'Audit Chain', desc: 'Blockchain-style verify' }
    ]
  });
  
  const needsFFmpeg = new Set(['frame-hash-all', 'video-metadata']);

  // Render sections
  sections.forEach(section => {
    const sectionDiv = document.createElement('div');
    sectionDiv.className = 'feature-section';
    sectionDiv.innerHTML = `<h4>${section.title}</h4>`;
    
    const grid = document.createElement('div');
    grid.className = 'feature-grid';
    
    section.features.forEach(feature => {
      const card = document.createElement('button');
      card.className = 'feature-card';
      card.disabled = needsFFmpeg.has(feature.id) && !hasFFmpeg;
      card.onclick = () => executeAction(feature.id, detectedFiles);
      card.innerHTML = `
        <span class="feature-name">${feature.name}${card.disabled ? '<em>needs FFmpeg</em>' : ''}</span>
        <span class="feature-desc">${feature.desc}</span>
      `;
      grid.appendChild(card);
    });
    
    sectionDiv.appendChild(grid);
    container.appendChild(sectionDiv);
  });
}

// Execute actions
async function executeAction(actionId, files) {
  const uploadedFiles = files;
  if (!uploadedFiles || uploadedFiles.length === 0) return;
  
  if (actionId === 'pixel-hash' || actionId === 'frame-hash-5') showJob('Starting...');
  
  try {
    if (TOOL_ACTIONS[actionId]) return await runToolAction(actionId, uploadedFiles);
    if (FEATURE_ACTIONS[actionId]) return await FEATURE_ACTIONS[actionId](uploadedFiles);
    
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
      default:
        endJob();
    }
  } catch (err) {
    endJob();
    alert('Error: ' + err.message);
  }
}

let cancelled = false;

function setProgress(fraction, text) {
  document.getElementById('loadingText').textContent = text;
  document.getElementById('progressBar').style.width = `${Math.min(100, fraction * 100)}%`;
}

// Progress bar and Cancel button are only for long jobs
function showJob(text) {
  cancelled = false;
  showLoading(text);
  setProgress(0, text);
  document.getElementById('jobControls').style.display = 'flex';
}

function endJob() {
  document.getElementById('jobControls').style.display = 'none';
  hideLoading();
}

function cancelHashing() {
  cancelled = true;
  window.api.cancelJob();
  window.api.cancelTool();
}

const itemName = item => item.fullPath || item.path || item.name;

// Hashes the files and returns { results, cancelled, warning, engine, seconds }
async function hashFiles(files, algorithms, rounds, key) {
  const collected = new Array(files.length);
  const started = Date.now();
  const engine = localStorage.getItem('selectedEngine') || 'auto';
  showJob('Starting...');

  window.api.onHashProgress(p => {
    p.results.forEach(r => collected[r.index] = r);
    const fraction = p.totalBytes ? p.doneBytes / p.totalBytes : p.done / p.total;
    const speed = p.doneBytes / Math.max(1, (Date.now() - started) / 1000);
    setProgress(fraction, `Hashing ${p.done}/${p.total} files • ${formatSize(p.doneBytes)} of ${formatSize(p.totalBytes)} • ${formatSize(speed)}/s`);
  });

  const outcome = await window.api.hashJob({
    files: files.map(item => ({ path: item.file.path, size: item.size })),
    algorithms, rounds, engine, key
  });
  // let the last progress message arrive
  await new Promise(resolve => setTimeout(resolve, 50));
  endJob();
  if (!outcome.success) {
    alert('Error: ' + outcome.error);
    return null;
  }
  return { ...outcome, results: collected, engine, seconds: (Date.now() - started) / 1000 };
}

async function runHashJob(files, algorithms, rounds, key) {
  const outcome = await hashFiles(files, algorithms, rounds, key);
  if (!outcome) return;
  const { results: collected, engine } = outcome;
  const prefix = key ? 'HMAC-' : '';

  const rows = [];
  collected.forEach(r => {
    if (!r) return; // not reached before Cancel
    rows.push({
      name: itemName(files[r.index]),
      lines: r.error ? [] : algorithms.map(a => [prefix + a.toUpperCase(), r.hashes[a]]),
      error: r.error
    });
  });

  const onGPU = collected.filter(r => r?.engine === 'GPU').length;
  const onCPU = rows.length - onGPU;
  const notes = [`${rows.length} of ${files.length} files in ${outcome.seconds.toFixed(1)}s`,
    [onGPU && `${onGPU} on GPU`, onCPU && `${onCPU} on CPU`].filter(Boolean).join(', '),
    engine.startsWith('cuda') && key ? 'HMAC runs on the CPU' : '',
    outcome.cancelled ? 'cancelled' : '', outcome.warning];
  showResults(outcome.cancelled ? 'Cancelled' : 'Hash Results', rows, notes.filter(Boolean).join(' • '));
}

const hashAllFiles = (files, algorithm, rounds) => runHashJob(files, [algorithm], rounds);
const hashAllAlgorithms = files => runHashJob(files, ['md5', 'sha1', 'sha256', 'sha3'], 1);

// Pixel hash images
async function pixelHashImages(images) {
  const rows = [];
  for (let i = 0; i < images.length && !cancelled; i++) {
    const name = itemName(images[i]);
    setProgress(i / images.length, `Decoding images... ${i + 1}/${images.length}`);
    try {
      const { hash, width, height } = await computePixelHash(images[i].file, 'sha256');
      rows.push({ name: `${name} (${width}×${height})`, lines: [['SHA256', hash]] });
    } catch (err) {
      rows.push({ name, lines: [], error: err.message });
    }
  }
  endJob();
  showResults('Pixel Hashes', rows, `${rows.length} of ${images.length} images`);
}

// Frame hash videos
async function frameHashVideos(videos) {
  const rows = [];
  for (let i = 0; i < videos.length && !cancelled; i++) {
    const name = itemName(videos[i]);
    setProgress(i / videos.length, `Reading video frames... ${i + 1}/${videos.length}`);
    try {
      const frames = await computeFrameHashes(videos[i].file, 'sha256');
      rows.push({ name, lines: frames.map(f => [`@ ${f.time.toFixed(1)}s`, f.hash]) });
    } catch (err) {
      rows.push({ name, lines: [], error: err.message });
    }
  }
  endJob();
  showResults('Video Frame Hashes', rows, `${rows.length} of ${videos.length} videos`);
}

// Results panel sits below the actions, so the selection stays as it is
function hashLine(label, hash) {
  return `
    <div class="hash-line">
      <span class="hash-label">${escapeHTML(label)}</span>
      <code>${escapeHTML(hash)}</code>
      <button class="copy-btn" data-hash="${escapeHTML(hash)}">Copy</button>
    </div>`;
}

function addResult(list, row) {
  const item = document.createElement('div');
  item.className = 'result-item';
  const total = row.all?.length || 0;
  item.innerHTML = `<div class="result-name">${escapeHTML(row.name)}</div>`
    + (row.error ? `<div class="result-error">❌ ${escapeHTML(row.error)}</div>` : '')
    + (row.lines || []).map(([label, value]) => hashLine(label, value)).join('')
    + (total > row.lines?.length ? `<p class="note">${total} entries in total: Save CSV has all of them</p>` : '')
    + (row.text !== undefined ? `<pre class="result-text">${escapeHTML(row.text)}</pre>` : '')
    + (row.textId !== undefined ? '<button class="btn btn-secondary btn-sm save-text">Save full text</button>' : '');
  item.querySelectorAll('.copy-btn').forEach(button => {
    button.onclick = async () => {
      await navigator.clipboard.writeText(button.dataset.hash);
      button.textContent = 'Copied ✓';
      setTimeout(() => button.textContent = 'Copy', 1200);
    };
  });
  const saveButton = item.querySelector('.save-text');
  if (saveButton) {
    saveButton.onclick = () => window.api.saveFile({
      defaultName: row.name.split('/').pop() + '.txt', extension: 'txt', textId: row.textId
    });
  }
  list.appendChild(item);
}

function toCSV(rows) {
  const cell = value => {
    let text = String(value);
    if (/^[=+\-@]/.test(text)) text = "'" + text; // spreadsheets would run it as a formula
    return `"${text.replace(/"/g, '""')}"`;
  };
  const lines = ['file,field,value,error'];
  rows.forEach(row => {
    const values = row.error ? [['', '']] : (row.all || row.lines);
    values.forEach(([label, value]) => lines.push([row.name, label, value, row.error || ''].map(cell).join(',')));
  });
  return lines.join('\r\n');
}

// Shows 200 results at a time; Save CSV always has all of them
function showResults(title, rows, note, actions = []) {
  const panel = document.getElementById('resultsPanel');
  panel.style.display = 'block';
  panel.innerHTML = `
    <div class="toolbar">
      <h3>${escapeHTML(title)}</h3>
      <button class="btn btn-secondary btn-sm">Save CSV</button>
    </div>
    <p class="note">${escapeHTML(note)}</p>
    <div></div>
    <button class="btn btn-secondary show-more"></button>`;
  const toolbar = panel.querySelector('.toolbar');
  const save = toolbar.querySelector('button');
  const more = panel.querySelector('.show-more');
  const list = more.previousElementSibling;
  let shown = 0;

  actions.forEach(([label, run]) => {
    const button = document.createElement('button');
    button.className = 'btn btn-primary btn-sm';
    button.textContent = label;
    button.onclick = run;
    toolbar.appendChild(button);
  });

  const showMore = () => {
    rows.slice(shown, shown + 200).forEach(row => addResult(list, row));
    shown = Math.min(rows.length, shown + 200);
    more.style.display = shown < rows.length ? 'block' : 'none';
    more.textContent = `Show more (${rows.length - shown} hidden)`;
  };
  more.onclick = showMore;
  save.onclick = async () => {
    const saved = await window.api.saveCSV(toCSV(rows));
    if (saved.success) save.textContent = 'Saved ✓';
    else if (saved.error) alert('Error: ' + saved.error);
  };

  showMore();
  setTimeout(() => panel.scrollIntoView({ behavior: 'smooth' }), 0);
}

// Reset
function resetUpload() {
  document.getElementById('uploadZone').style.display = 'block';
  document.getElementById('detectionPanel').style.display = 'none';
  document.getElementById('smartFileInput').value = '';
  allItems = [];
  selected = new Set();
}
