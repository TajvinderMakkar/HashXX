// Smart Upload Module - Auto-detect and suggest 25+ actions

// Default algorithms: SHA-256, SHA-512, MD5
const DEFAULT_ALGORITHMS = ['sha256', 'sha512', 'md5'];

// File browser state
let allItems = [];
let selected = new Set(); // indexes into allItems
let rootFolder = null;
let currentFolder = null;
let rowLimit = 500;

const escapeHTML = value => String(value).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function formatDuration(seconds) {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), sec = Math.floor(seconds % 60);
  return h ? `${h}h ${m}m` : m ? `${m}m ${sec}s` : `${sec}s`;
}

function formatSize(bytes) {
  if (bytes < 10000) return `${bytes} bytes`;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < 3) { value /= 1024; unit++; }
  return `${value.toFixed(2)} ${['KB', 'MB', 'GB', 'TB'][unit]}`;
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

// Filters of the file list
let searchText = '';
let typeFilter = 'all';
const TYPE_GROUPS = { image: 'image', video: 'video', document: 'document', text: 'document', archive: 'archive' };
const GROUP_LABELS = [['all', 'All'], ['image', 'Images'], ['video', 'Videos'], ['document', 'Docs'], ['archive', 'Archives'], ['other', 'Other']];
const groupOf = item => TYPE_GROUPS[item.category] || 'other';
const filtering = () => typeFilter !== 'all' || searchText !== '';
const matches = id => {
  const item = allItems[id];
  return (typeFilter === 'all' || groupOf(item) === typeFilter)
    && (!searchText || (item.fullPath || item.path || item.name).toLowerCase().includes(searchText));
};

// Entry point after an upload
function displayDetectedFiles(detectedFiles) {
  allItems = detectedFiles;
  selected = new Set();
  rootFolder = buildTree(detectedFiles);
  searchText = '';
  typeFilter = 'all';
  const search = document.getElementById('fileSearch');
  if (search) search.value = '';

  // A single uploaded folder opens straight away
  currentFolder = rootFolder.folders.size === 1 && rootFolder.files.length === 0
    ? [...rootFolder.folders.values()][0]
    : rootFolder;

  document.getElementById('resultsPanel').style.display = 'none';
  renderBrowser();
  suggestActions();
}

// Types came in from the background check: redraw without losing the scroll position
function refreshTypes() {
  const list = document.getElementById('detectedFiles');
  const top = list.scrollTop;
  renderBrowser();
  list.scrollTop = top;
  suggestActions();
}

function renderChips() {
  const box = document.getElementById('typeChips');
  box.innerHTML = '';
  const counts = {};
  currentFolder.ids.forEach(id => { const g = groupOf(allItems[id]); counts[g] = (counts[g] || 0) + 1; });
  GROUP_LABELS.forEach(([key, label]) => {
    const count = key === 'all' ? currentFolder.ids.length : counts[key] || 0;
    if (key !== 'all' && !count) return;
    const chip = document.createElement('button');
    chip.className = 'chip' + (typeFilter === key ? ' active' : '');
    chip.textContent = `${label} ${count}`;
    chip.onclick = () => { typeFilter = key; renderBrowser(); };
    box.appendChild(chip);
  });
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
  renderChips();

  const list = document.getElementById('detectedFiles');
  list.innerHTML = '';

  const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true });

  const folders = [...currentFolder.folders.values()]
    .filter(folder => !filtering() || folder.ids.some(matches))
    .sort((a, b) => byName(a.name, b.name));
  const files = currentFolder.files
    .filter(matches)
    .sort((a, b) => byName(allItems[a].name, allItems[b].name));

  folders.slice(0, rowLimit)
    .forEach(folder => {
      const ids = filtering() ? folder.ids.filter(matches) : folder.ids;
      const row = makeRow('📁', folder.name,
        `${ids.length} file${ids.length === 1 ? '' : 's'} • ${formatSize(ids.reduce((sum, id) => sum + allItems[id].size, 0))}`, ids, 'folder');
      const open = document.createElement('button');
      open.className = 'open-btn';
      open.textContent = 'Open ›';
      open.onclick = e => { e.preventDefault(); openFolder(folder); };
      row.appendChild(open);
      row.ondblclick = () => openFolder(folder);
      list.appendChild(row);
    });

  files
    .slice(0, Math.max(0, rowLimit - folders.length))
    .forEach(id => {
      const item = allItems[id];
      const row = makeRow(item.icon, item.name, `${item.type} • ${formatSize(item.size)}`, [id], groupOf(item));
      list.appendChild(row);
    });

  if (!folders.length && !files.length) {
    list.innerHTML = `<p class="empty-hint">${filtering() ? 'No files match the search or filter.' : 'This folder is empty.'}</p>`;
  }

  const hidden = folders.length + files.length - rowLimit;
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
function makeRow(icon, name, meta, ids, group = 'other') {
  const row = document.createElement('label');
  row.className = 'item';
  row.title = name;
  row.innerHTML = `
    <input type="checkbox">
    <span class="item-icon grp-${group}">${icon}</span>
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
  document.getElementById('selectionInfo').classList.toggle('on', selected.size > 0);
}

// "Select all" and "Clear" act on the folder being viewed
function selectAllHere() { setSelected(currentFolder.ids.filter(matches), true); }
function clearSelection() { setSelected([...selected], false); }

// Get ALL available features based on file categories (25+ features)
let hasFFmpeg = false;
window.api.ffmpegAvailable().then(found => hasFFmpeg = found);

let activeTab = 'hash';
const QUICK_LIST = [['md5', 'MD5'], ['sha1', 'SHA-1'], ['sha256', 'SHA-256'], ['sha384', 'SHA-384'], ['sha512', 'SHA-512'], ['sha3', 'SHA3-256'], ['blake3', 'BLAKE3'], ['crc32', 'CRC32'], ['xxh32', 'xxHash32']];

// Everything the user can customise lives in Settings (saved on this PC)
const settings = {
  algorithms() {
    try {
      const saved = JSON.parse(localStorage.getItem('algorithms'));
      const valid = QUICK_LIST.map(([key]) => key).filter(key => saved?.includes(key));
      return valid.length ? valid : [...DEFAULT_ALGORITHMS];
    } catch (err) {
      return [...DEFAULT_ALGORITHMS];
    }
  },
  setAlgorithms: list => localStorage.setItem('algorithms', JSON.stringify(list)),
  rounds: () => Number(localStorage.getItem('rounds') || 1),
  metadata: () => localStorage.getItem('includeMetadata') !== 'false',
  merkle: () => localStorage.getItem('masterHash') === 'true' // off until the user allows it
};

// The ticked algorithms, in a fixed order
const selectedAlgorithms = () => QUICK_LIST.map(([key]) => key).filter(key => settings.algorithms().includes(key));

function toggleAlgorithm(key, on) {
  const chosen = new Set(settings.algorithms());
  on ? chosen.add(key) : chosen.delete(key);
  if (chosen.size) settings.setAlgorithms([...chosen]); // at least one stays on
  return settings.algorithms().includes(key);
}

// The big "Hash" button
async function quickHash() {
  await window.typesReady;
  const files = [...selected].sort((a, b) => a - b).map(id => allItems[id]);
  if (!files.length) return;
  try {
    await runHashJob(files, selectedAlgorithms(), settings.rounds());
  } catch (err) {
    endJob();
    alert('Error: ' + err.message);
  }
}

let showAllAlgorithms = false;
let moreToolsOpen = false;

function suggestActions() {
  const container = document.getElementById('suggestedActions');
  const detectedFiles = [...selected].sort((a, b) => a - b).map(id => allItems[id]);

  if (detectedFiles.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Tick the files you want</h3>
        <p>Click the box next to a file or folder.</p>
        <p class="tip">Ctrl+A selects everything in the folder.</p>
      </div>`;
    return;
  }
  const totalSize = detectedFiles.reduce((sum, f) => sum + f.size, 0);
  const chosen = settings.algorithms();
  const visible = QUICK_LIST.filter(([key]) => showAllAlgorithms || DEFAULT_ALGORITHMS.includes(key) || chosen.includes(key));
  const rounds = settings.rounds();
  container.innerHTML = `
    <div class="quick">
      <div class="quick-head"><h3>Hashing Algorithm</h3><span>${detectedFiles.length} file${detectedFiles.length === 1 ? '' : 's'} • ${formatSize(totalSize)}</span></div>
      <p class="tip">Click a name to turn it on or off.</p>
      <div class="chips algo-chips">${visible.map(([key, label]) =>
        `<button class="chip${chosen.includes(key) ? ' active' : ''}" data-algo="${key}" aria-pressed="${chosen.includes(key)}">${label}</button>`).join('')}
        <button class="chip chip-more" id="moreAlgosBtn">${showAllAlgorithms ? '- Less' : '+ More'}</button>
      </div>
      ${rounds > 1 ? `<p class="tip">${rounds} rounds (changed in Settings)</p>` : ''}
      <button class="btn btn-primary btn-big" id="quickHashBtn">1. ▶ Hash ${detectedFiles.length === 1 ? 'file' : detectedFiles.length + ' files'}</button>
      <button class="btn btn-primary btn-big" id="quickReportBtn">2. 📄 PDF report</button>
      <button class="btn btn-secondary btn-big" id="quickDetailsBtn">ℹ File details</button>
      <button class="btn btn-secondary btn-big" id="quickVerifyBtn" title="Compare the file with a known checksum">✔ Verify a hash</button>
    </div>
    <button class="btn btn-secondary btn-big" id="moreToolsBtn" aria-expanded="${moreToolsOpen}">${moreToolsOpen ? '▲ Hide more tools' : '▼ More tools'}</button>
    <div id="moreTools" style="display:${moreToolsOpen ? 'block' : 'none'}">
      <div class="atabs"></div>
      <div class="tabpanes"></div>
    </div>`;

  document.getElementById('moreAlgosBtn').onclick = () => {
    showAllAlgorithms = !showAllAlgorithms;
    suggestActions();
  };
  container.querySelectorAll('.algo-chips .chip[data-algo]').forEach(chip => {
    chip.onclick = () => {
      const on = toggleAlgorithm(chip.dataset.algo, !chip.classList.contains('active'));
      chip.classList.toggle('active', on);
      chip.setAttribute('aria-pressed', on);
    };
  });
  document.getElementById('quickHashBtn').onclick = quickHash;
  document.getElementById('quickReportBtn').onclick = () => executeAction('export-report', detectedFiles);
  document.getElementById('quickDetailsBtn').onclick = () => executeAction('file-details', detectedFiles);
  document.getElementById('quickVerifyBtn').onclick = () => executeAction('hash-verify', detectedFiles);
  document.getElementById('moreToolsBtn').onclick = () => {
    moreToolsOpen = !moreToolsOpen;
    suggestActions();
  };
  
  const count = group => detectedFiles.filter(f => groupOf(f) === group).length;
  const categories = { image: count('image'), video: count('video'), document: count('document'), archive: count('archive') };

  // Actions grouped in tabs - with collapsible sections
  const tabs = [
    { key: 'hash', label: '🔐 Hash', sections: [
      { title: 'Basic', features: [
        { id: 'hash-md5', name: 'MD5 Hash', desc: 'Fast 128-bit hash' },
        { id: 'hash-sha1', name: 'SHA-1 Hash', desc: '160-bit hash' },
        { id: 'hash-sha256', name: 'SHA-256 Hash', desc: 'Standard 256-bit (recommended)' }
      ] },
      { title: 'Advanced Hashing', features: [
        { id: 'hash-sha3', name: 'SHA3-256 Hash', desc: 'Latest standard' },
        { id: 'hash-sha512', name: 'SHA-512 Hash', desc: '512-bit, strongest SHA-2' },
        { id: 'hash-blake3', name: 'BLAKE3 Hash', desc: 'Modern and very fast' },
        { id: 'hash-all-algos', name: 'All Algorithms', desc: 'All nine algorithms at once' },
        { id: 'hash-verify', name: 'Verify Checksum', desc: 'Compare with a known hash or SHA256SUMS file' },
        { id: 'hash-multi', name: 'Choose Algorithms', desc: 'Any mix of MD5, SHA-1/384/512, SHA3, BLAKE3, CRC32, xxHash' }
      ] },
      { title: 'Special', features: [
        { id: 'hash-rounds-100', name: '100 Rounds Hash', desc: 'Repeated hashing' },
        { id: 'hash-rounds-1000', name: '1000 Rounds Hash', desc: 'Slower, harder to brute force' },
        { id: 'hash-hmac', name: 'HMAC with Salt', desc: 'Keyed hash, needs a secret key' },
        { id: 'hash-merkle', name: 'Merkle Tree', desc: 'Sorts files by path, hashes each, then one master hash' },
        { id: 'text-hash', name: 'Text/Password Hash', desc: 'Hash any text or password' }
      ] }
    ] }
  ];
  if (categories.image > 0) tabs.push({ key: 'image', label: `🖼️ Images ${categories.image}`, sections: [
    { title: 'Image Analysis', features: [
      { id: 'pixel-hash', name: 'Pixel Data Hash', desc: 'Hash the actual RGBA pixels' },
      { id: 'perceptual-hash', name: 'Perceptual Hash', desc: 'Find similar-looking images' },
      { id: 'image-metadata', name: 'Extract Metadata', desc: 'EXIF, size, format' },
      { id: 'duplicate-images', name: 'Find Duplicates', desc: 'Same or near-same images' }
    ] }
  ] });
  
  if (categories.video > 0) tabs.push({ key: 'video', label: `🎬 Videos ${categories.video}`, sections: [
    { title: 'Video Analysis', features: [
      { id: 'frame-hash-5', name: 'Hash 5 Frames', desc: 'Sample key frames' },
      { id: 'frame-hash-all', name: 'Hash All Frames', desc: 'Every frame (needs FFmpeg)' },
      { id: 'video-metadata', name: 'Video Metadata', desc: 'Duration, codec, size' },
      { id: 'video-fingerprint', name: 'Video Fingerprint', desc: 'Compact visual signature' }
    ] }
  ] });
  
  if (categories.document > 0) tabs.push({ key: 'document', label: `📄 Docs ${categories.document}`, sections: [
    { title: 'Document Tools', features: [
      { id: 'doc-text-extract', name: 'Extract Text', desc: 'Read the text inside' },
      { id: 'doc-metadata', name: 'Metadata', desc: 'Author, dates, properties' },
      { id: 'doc-hash-pages', name: 'Hash Per Page', desc: 'One hash for every page' }
    ] }
  ] });
  
  if (categories.archive > 0) tabs.push({ key: 'archive', label: `📦 Archives ${categories.archive}`, sections: [
    { title: 'Archive Tools', features: [
      { id: 'archive-list', name: 'List Contents', desc: 'Show the files inside' },
      { id: 'archive-hash-each', name: 'Hash Each File', desc: 'Hash everything inside' },
      { id: 'archive-verify', name: 'Verify Integrity', desc: 'Check the archive is intact' }
    ] }
  ] });
  
  tabs.push({ key: 'analyze', label: '🔍 Analyze', sections: [
    { title: 'Analysis Tools', features: [
      { id: 'compare-files', name: 'Compare Files', desc: 'Byte by byte, needs 2 or more' },
      { id: 'duplicate-detect', name: 'Duplicate Detection', desc: 'Find identical files' },
      { id: 'file-signature', name: 'File Signature', desc: 'Check the real type (magic bytes)' },
      { id: 'entropy-analysis', name: 'Entropy Analysis', desc: 'Measure randomness' }
    ] }
  ] });
  
  tabs.push({ key: 'export', label: '📊 Export', sections: [
    { title: 'Export Options', features: [
      { id: 'export-json', name: 'Export JSON', desc: 'Hashes and Merkle root as JSON' },
      { id: 'export-report', name: 'Generate Report', desc: 'Full PDF or HTML report' },
      { id: 'chain-audit', name: 'Audit Chain', desc: 'Save now, verify changes later' }
    ] }
  ] });

  const needsFFmpeg = new Set(['frame-hash-all', 'video-metadata']);
  if (!tabs.some(t => t.key === activeTab)) activeTab = 'hash';

  const tabBar = container.querySelector('.atabs');
  const panes = container.querySelector('.tabpanes');
  tabs.forEach(tab => {
    const button = document.createElement('button');
    button.className = 'atab' + (tab.key === activeTab ? ' active' : '');
    button.textContent = tab.label;
    button.onclick = () => {
      activeTab = tab.key;
      tabBar.querySelectorAll('.atab').forEach(b => b.classList.toggle('active', b === button));
      panes.querySelectorAll('.tabpane').forEach(p => p.classList.toggle('active', p.dataset.tab === tab.key));
    };
    tabBar.appendChild(button);

    const pane = document.createElement('div');
    pane.className = 'tabpane' + (tab.key === activeTab ? ' active' : '');
    pane.dataset.tab = tab.key;
    tab.sections.forEach(section => {
      const sectionDiv = document.createElement('div');
      sectionDiv.className = 'feature-section';
      
      if (section.title) sectionDiv.innerHTML = `<h4>${section.title}</h4>`;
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
      pane.appendChild(sectionDiv);
    });
    panes.appendChild(pane);
  });
}

// Execute actions
async function executeAction(actionId, files) {
  await window.typesReady; // the file types must be final first
  const uploadedFiles = files;
  if (!uploadedFiles || uploadedFiles.length === 0) return;
  
  // Text hash action
  if (actionId === 'text-hash') {
    document.getElementById('textDialog').showModal();
    document.getElementById('textInput').focus();
    return;
  }
  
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
      case 'hash-sha512':
        await hashAllFiles(uploadedFiles, 'sha512', 1);
        break;
      case 'hash-blake3':
        await hashAllFiles(uploadedFiles, 'blake3', 1);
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
    const seconds = Math.max(1, (Date.now() - started) / 1000);
    const speed = p.doneBytes / seconds;
    const left = speed > 0 && p.totalBytes > p.doneBytes ? (p.totalBytes - p.doneBytes) / speed : 0;
    setProgress(fraction, `${Math.floor(fraction * 100)}% • ${p.done}/${p.total} files • ${formatSize(p.doneBytes)} of ${formatSize(p.totalBytes)}`
      + ` • ${formatSize(speed)}/s` + (left > 3 ? ` • about ${formatDuration(left)} left` : ''));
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
      lines: r.error ? [] : algorithms.map(a => [prefix + (QUICK_LIST.find(([k]) => k === a)?.[1] || a.toUpperCase()), r.hashes[a]]),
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
const hashAllAlgorithms = files => runHashJob(files, QUICK_LIST.map(([key]) => key), 1);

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
      toast('Hash copied');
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

// The CSV is named after the uploaded folder (or the file, or "hashes" for a mix)
function csvName() {
  const clean = text => text.replace(/[<>:"/\\|?*]/g, '_').split('').filter(c => c.charCodeAt(0) > 31).join('').trim();
  let name = 'hashes';
  if (rootFolder) {
    const top = rootFolder.files.length === 0 && rootFolder.folders.size === 1 ? [...rootFolder.folders.values()][0].name : '';
    if (top) name = top;
    else if (allItems.length === 1) name = allItems[0].name.replace(/\.[^.]*$/, '') || allItems[0].name;
  }
  return clean(name) || 'hashes';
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
      <button class="btn btn-secondary btn-sm copy-all">Copy all</button>
    </div>
    <p class="note">${escapeHTML(note)}</p>
    ${rows.length > 6 ? '<input type="search" class="result-search" placeholder="Filter results by file name or hash..." autocomplete="off">' : ''}
    <div class="result-list"></div>
    <button class="btn btn-secondary show-more"></button>`;
  const toolbar = panel.querySelector('.toolbar');
  const save = toolbar.querySelector('button');
  const copyAll = toolbar.querySelector('.copy-all');
  const more = panel.querySelector('.show-more');
  const list = panel.querySelector('.result-list');
  const search = panel.querySelector('.result-search');
  let visible = rows;
  let shown = 0;

  actions.forEach(([label, run]) => {
    const button = document.createElement('button');
    button.className = 'btn btn-primary btn-sm';
    button.textContent = label;
    button.onclick = run;
    toolbar.appendChild(button);
  });

  const showMore = () => {
    visible.slice(shown, shown + 200).forEach(row => addResult(list, row));
    shown = Math.min(visible.length, shown + 200);
    more.style.display = shown < visible.length ? 'block' : 'none';
    more.textContent = `Show more (${visible.length - shown} hidden)`;
  };
  more.onclick = showMore;
  if (search) {
    search.oninput = () => {
      const text = search.value.trim().toLowerCase();
      visible = text ? rows.filter(r => r.name.toLowerCase().includes(text)
        || (r.lines || []).some(([, value]) => String(value).toLowerCase().includes(text))) : rows;
      list.innerHTML = '';
      shown = 0;
      showMore();
      if (!visible.length) list.innerHTML = '<p class="empty-hint">No result matches the filter.</p>';
    };
  }
  save.onclick = async () => {
    const saved = await window.api.saveCSV({
      text: toCSV(rows), name: csvName(), fileCount: rows.length, algorithms: selectedAlgorithms()
    });
    if (saved.success) {
      save.textContent = 'Saved ✓';
      panel.querySelector('.note').textContent = `CSV saved. Report ID ${saved.id} • file hash (SHA-256) ${saved.hash}`;
      toast('CSV saved');
    }
    else if (saved.error) alert('Error: ' + saved.error);
  };
  copyAll.onclick = async () => {
    const NL = String.fromCharCode(10);
    const text = rows.map(r => [r.name, ...(r.error ? [`  error: ${r.error}`] : (r.all || r.lines).map(([l, v]) => `  ${l}: ${v}`))].join(NL)).join(NL + NL);
    await navigator.clipboard.writeText(text);
    toast(`Copied ${rows.length} result${rows.length === 1 ? '' : 's'}`);
  };

  showMore();
  setTimeout(() => panel.scrollIntoView({ behavior: 'smooth' }), 0);
}

// Reset
function resetUpload() {
  detectToken++;
  document.getElementById('typeStatus').textContent = '';
  document.getElementById('uploadZone').style.display = 'block';
  document.getElementById('detectionPanel').style.display = 'none';
  document.getElementById('smartFileInput').value = '';
  allItems = [];
  selected = new Set();
}
