// Renderer side of the advanced, image, video, document, archive,
// analysis and export features. Uses helpers from renderer_smart.js.

const sha256Bytes = async bytes => (await window.api.hashBytes({ data: bytes, algorithm: 'sha256' })).hash;
const textBytes = text => new TextEncoder().encode(text);
const fromHex = hex => Uint8Array.from(hex.match(/../g), h => parseInt(h, 16));
const concatBytes = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((offset, p) => { out.set(p, offset); return offset + p.length; }, 0);
  return out;
};
const byPath = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

// ---------- Per-file tools that run in the main process ----------
const TOOL_ACTIONS = {
  'file-signature': ['signature', 'File Signatures'],
  'entropy-analysis': ['entropy', 'Entropy Analysis'],
  'archive-list': ['archive-list', 'Archive Contents', 'archive'],
  'archive-hash-each': ['archive-hash', 'Hash of Every File Inside (SHA-256)', 'archive'],
  'archive-verify': ['archive-verify', 'Archive Integrity', 'archive'],
  'doc-text-extract': ['doc-text', 'Extracted Text', 'document'],
  'doc-metadata': ['doc-meta', 'Document Metadata', 'document'],
  'doc-hash-pages': ['doc-pages', 'Hash Per Page (SHA-256 of page text)', 'document'],
  'image-metadata': ['image-meta', 'Image Metadata', 'image'],
  'video-metadata': ['video-meta', 'Video Metadata', 'video'],
  'frame-hash-all': ['video-frames', 'All Video Frames (SHA-256)', 'video']
};

const inCategory = (files, category) => files.filter(f =>
  category === 'document' ? f.category === 'document' || f.category === 'text' : !category || f.category === category);

// Calls `work` for every file, with progress and cancel
async function forEachFile(files, label, work) {
  const rows = [];
  showJob(label);
  for (let i = 0; i < files.length && !cancelled; i++) {
    setProgress(i / files.length, `${label} ${i + 1}/${files.length}: ${files[i].name}`);
    try {
      rows.push(await work(files[i], i));
    } catch (err) {
      rows.push({ name: itemName(files[i]), lines: [], error: err.message });
    }
  }
  endJob();
  return rows;
}

async function runToolAction(actionId, selection) {
  const [tool, title, category] = TOOL_ACTIONS[actionId];
  const files = inCategory(selection, category);

  const rows = await forEachFile(files, title, async item => {
    const result = await window.api.runTool({ tool, path: item.file.path });
    if (tool === 'image-meta' && !result.error) {
      try {
        const bitmap = await createImageBitmap(item.file);
        result.lines.splice(1, 0, ['Dimensions', `${bitmap.width} × ${bitmap.height} pixels`]);
        bitmap.close();
      } catch (err) {
        result.lines.splice(1, 0, ['Dimensions', 'Cannot decode this image']);
      }
    }
    return { name: itemName(item), ...result };
  });

  showResults(title, rows, `${rows.length} of ${files.length} file(s)`);
}

// ---------- HMAC ----------
function askKey() {
  return new Promise(resolve => {
    const dialog = document.getElementById('keyDialog');
    const form = dialog.querySelector('form');
    const input = document.getElementById('hmacKey');
    input.value = '';
    dialog.returnValue = '';
    form.onsubmit = () => dialog.returnValue = 'ok';
    dialog.onclose = () => resolve(dialog.returnValue === 'ok' && input.value
      ? { key: input.value, algorithm: document.getElementById('hmacAlgo').value }
      : null);
    dialog.showModal();
    input.focus();
  });
}

async function runHMAC(files) {
  const answer = await askKey();
  if (!answer) return;
  await runHashJob(files, [answer.algorithm], 1, answer.key);
}

// ---------- Several algorithms at once ----------
function askAlgorithms() {
  return new Promise(resolve => {
    const dialog = document.getElementById('algoDialog');
    const boxes = [...dialog.querySelectorAll('input[type=checkbox]')];
    dialog.returnValue = '';
    dialog.querySelector('form').onsubmit = () => dialog.returnValue = 'ok';
    dialog.onclose = () => {
      const algorithms = boxes.filter(b => b.checked).map(b => b.value);
      resolve(dialog.returnValue === 'ok' && algorithms.length
        ? { algorithms, rounds: Number(document.getElementById('algoRounds').value) }
        : null);
    };
    dialog.showModal();
  });
}

async function runMultiAlgo(files) {
  const answer = await askAlgorithms();
  if (!answer) return;
  await runHashJob(files, answer.algorithms, answer.rounds);
}

// ---------- Merkle tree ----------
// leaf = H(0x00 | path | 0x00 | file hash), node = H(0x01 | left | right).
// An unpaired node moves up unchanged.
async function merkleLevels(entries) {
  let level = [];
  for (const entry of entries) {
    level.push(await sha256Bytes(concatBytes([0], textBytes(entry.name), [0], fromHex(entry.hash))));
  }
  const levels = [level];
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 < level.length
        ? await sha256Bytes(concatBytes([1], fromHex(level[i]), fromHex(level[i + 1])))
        : level[i]);
    }
    levels.push(level = next);
  }
  return levels;
}

// SHA-256 (and any other algorithms) of the files, sorted by path
async function hashEntries(files, algorithms = ['sha256']) {
  const outcome = await hashFiles(files, algorithms, 1);
  if (!outcome) return null;
  if (outcome.cancelled) return null;
  return files.map((item, i) => {
    const result = outcome.results[i];
    return {
      name: itemName(item), size: item.size, type: item.type, path: item.file.path,
      hash: result?.hashes?.sha256, hashes: result?.hashes,
      error: result?.error || (result ? undefined : 'Not hashed')
    };
  }).sort(byPath);
}

// Stop if any file failed: a tree or chain with holes would be misleading
function requireAll(entries, title) {
  const failed = entries.filter(e => e.error);
  if (!failed.length) return true;
  showResults(title, failed.map(e => ({ name: e.name, lines: [], error: e.error })),
    `Not created: ${failed.length} file(s) could not be read`);
  return false;
}

async function runMerkle(files) {
  const entries = await hashEntries(files);
  if (!entries || !requireAll(entries, 'Merkle Tree')) return;
  showJob('Building Merkle tree...');
  const levels = await merkleLevels(entries);
  endJob();

  const root = levels[levels.length - 1][0];
  const rows = [{ name: '🌳 Folder master hash', lines: [['MASTER HASH (Merkle root)', root]] }];
  levels.slice(0, -1).reverse().forEach((level, depth) => {
    const leaves = depth === levels.length - 2;
    rows.push({
      name: leaves ? 'Leaves (one per file)' : `Level ${depth + 1}`,
      lines: level.slice(0, 100).map((hash, i) => [leaves ? entries[i].name : `Node ${i + 1}`, hash]),
      all: level.map((hash, i) => [leaves ? entries[i].name : `Node ${i + 1}`, hash])
    });
  });
  showResults('Merkle Tree (SHA-256)', rows, `${entries.length} file(s), ${levels.length} level(s)`,
    [['Save tree (JSON)', () => saveText('merkle-tree.json', 'json',
      JSON.stringify({ root, files: entries.map(e => ({ path: e.name, sha256: e.hash })), levels }, null, 2))]]);
}

// ---------- Duplicates and comparison ----------
async function runDuplicates(files) {
  // Only files with the same size can be identical, so only those get hashed
  const bySize = new Map();
  files.forEach(f => bySize.set(f.size, [...(bySize.get(f.size) || []), f]));
  const candidates = [...bySize.values()].filter(group => group.length > 1).flat();

  const entries = candidates.length ? await hashEntries(candidates) : [];
  if (!entries) return;
  const groups = new Map();
  entries.filter(e => !e.error).forEach(e => groups.set(e.hash, [...(groups.get(e.hash) || []), e]));
  const duplicates = [...groups.values()].filter(group => group.length > 1);
  const wasted = duplicates.reduce((sum, g) => sum + g[0].size * (g.length - 1), 0);

  const rows = duplicates.map((group, i) => ({
    name: `Group ${i + 1}: ${group.length} identical files (${formatSize(group[0].size)} each)`,
    lines: [['SHA256', group[0].hash], ...group.map((e, n) => [`Copy ${n + 1}`, e.name])]
  }));
  entries.filter(e => e.error).forEach(e => rows.push({ name: e.name, lines: [], error: e.error }));
  if (!duplicates.length) rows.unshift({ name: '✅ No duplicates found', lines: [] });
  showResults('Duplicate Detection', rows,
    `${files.length} file(s) checked, ${duplicates.length} group(s), ${formatSize(wasted)} can be freed`);
}

async function runCompare(files) {
  if (files.length < 2) return alert('Select at least 2 files to compare');
  const [reference, ...others] = files;
  const rows = await forEachFile(others, 'Comparing', async item => ({
    name: `${itemName(reference)}  ⇄  ${itemName(item)}`,
    ...await window.api.runTool({ tool: 'compare', path: reference.file.path, options: { other: item.file.path } })
  }));
  showResults('File Comparison', rows, `Every file is compared with the first one: ${itemName(reference)}`);
}

// ---------- Perceptual hashes (similar images and videos) ----------
const SIMILAR_BITS = 10; // out of 64

async function perceptualOfFile(file) {
  const bitmap = await createImageBitmap(file);
  try {
    return perceptualHash(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

const similarity = distance => `${Math.round((1 - distance / 64) * 100)}% similar`;

async function runPerceptual(selection) {
  const images = inCategory(selection, 'image');
  const hashes = [];
  const rows = await forEachFile(images, 'Perceptual hashing', async item => {
    const hash = await perceptualOfFile(item.file);
    hashes.push({ name: itemName(item), hash });
    return { name: itemName(item), lines: [['pHash', hash]] };
  });

  // Comparing every pair is only practical for a moderate number of images
  const matches = [];
  for (let i = 0; i < Math.min(hashes.length, 2000); i++) {
    for (let j = i + 1; j < Math.min(hashes.length, 2000); j++) {
      const distance = hammingDistance(hashes[i].hash, hashes[j].hash);
      if (distance <= SIMILAR_BITS) matches.push([similarity(distance), `${hashes[i].name}  ≈  ${hashes[j].name}`]);
    }
  }
  if (matches.length) rows.unshift({ name: '🔎 Similar images', lines: matches.slice(0, 100), all: matches });
  showResults('Perceptual Hashes', rows, `${images.length} image(s), ${matches.length} similar pair(s)`);
}

async function runImageDuplicates(selection) {
  const images = inCategory(selection, 'image');
  const entries = [];
  const rows = await forEachFile(images, 'Checking images', async item => {
    const pixels = (await computePixelHash(item.file, 'sha256')).hash;
    entries.push({ name: itemName(item), pixels, phash: await perceptualOfFile(item.file) });
    return null;
  });

  // Group: same pixels, or looks the same (perceptual hash very close)
  const groups = [];
  entries.forEach(entry => {
    const group = groups.find(g => g[0].pixels === entry.pixels || hammingDistance(g[0].phash, entry.phash) <= 5);
    group ? group.push(entry) : groups.push([entry]);
  });

  const out = groups.filter(g => g.length > 1).map((group, i) => ({
    name: `Group ${i + 1}: ${group.length} matching images`,
    lines: group.map(e => [e.pixels === group[0].pixels ? 'Same pixels' : 'Looks similar', e.name])
  }));
  if (!out.length) out.push({ name: '✅ No duplicate images found', lines: [] });
  showResults('Duplicate Images', out.concat(rows.filter(r => r?.error)), `${images.length} image(s) checked`);
}

async function runVideoFingerprint(selection) {
  const videos = inCategory(selection, 'video');
  const prints = [];
  const rows = await forEachFile(videos, 'Fingerprinting', async item => {
    const frames = await computeFrameFingerprint(item.file, 16);
    const fingerprint = await sha256Bytes(textBytes(frames.join('')));
    prints.push({ name: itemName(item), frames });
    return { name: itemName(item), lines: [['Fingerprint', fingerprint], ['Visual code', frames.join(' ')]] };
  });

  const matches = [];
  for (let i = 0; i < prints.length; i++) {
    for (let j = i + 1; j < prints.length; j++) {
      const distance = prints[i].frames.reduce((sum, h, k) => sum + hammingDistance(h, prints[j].frames[k]), 0) / 16;
      if (distance <= SIMILAR_BITS) matches.push([similarity(distance), `${prints[i].name}  ≈  ${prints[j].name}`]);
    }
  }
  if (matches.length) rows.unshift({ name: '🔎 Similar videos', lines: matches });
  showResults('Video Fingerprints', rows, `${videos.length} video(s), 16 frames each, ${matches.length} similar pair(s)`);
}

// ---------- Export and reports ----------
async function saveText(defaultName, extension, content) {
  const saved = await window.api.saveFile({ defaultName, extension, content });
  if (saved.error) alert('Error: ' + saved.error);
  else if (saved.success) alert('Saved: ' + saved.path);
}

// Hashes with the algorithms chosen on screen. The master hash is made only if Settings allows it.
async function collectRecords(files) {
  const algorithms = selectedAlgorithms();
  const needed = [...new Set([...algorithms, 'sha256'])];
  const entries = await hashEntries(files, needed);
  if (!entries) return null;
  const records = entries.map(e => ({
    name: e.name, path: e.path, type: e.type, size: e.size, error: e.error,
    hashes: e.error ? {} : Object.fromEntries(algorithms.map(a => [a, e.hashes[a]]))
  }));
  let merkleRoot = null;
  const readable = entries.filter(e => !e.error);
  if (settings.merkle() && readable.length === entries.length) {
    const levels = await merkleLevels(readable);
    merkleRoot = levels[levels.length - 1][0];
  }
  return { records, algorithms, merkleRoot };
}

const recordRows = data => data.records.map(r => ({
  name: r.name, error: r.error,
  lines: r.error ? [] : data.algorithms.map(a => [HASH_LABEL[a], r.hashes[a]])
}));

async function runExportJSON(files) {
  const data = await collectRecords(files);
  if (!data) return;
  const content = JSON.stringify({
    generatedAt: new Date().toISOString(), fileCount: data.records.length,
    algorithms: data.algorithms, ...(data.merkleRoot && { merkleRoot: data.merkleRoot }),
    files: data.records.map(r => ({ file: r.name, type: r.type, size: r.size, ...r.hashes, error: r.error }))
  }, null, 2);
  const save = () => saveText('hashes.json', 'json', content);
  showResults('Export JSON', recordRows(data), `${data.records.length} file(s) ready`, [['Save JSON', save]]);
  await save();
}

// One click: hash, ask where to save, then show the ID and hash on screen
async function runReport(files, format = 'pdf') {
  const data = await collectRecords(files);
  if (!data) return;
  const save = async kind => {
    showLoading('Making the report, please wait...');
    let saved;
    try {
      saved = await window.api.saveReport({
        format: kind, files: data.records, algorithms: data.algorithms,
        merkleRoot: data.merkleRoot, includeMetadata: settings.metadata()
      });
    } finally {
      hideLoading();
    }
    if (saved.error) return alert('Error: ' + saved.error);
    show(saved.success ? saved : null);
  };
  const show = saved => {
    const first = saved
      ? { name: '✅ Report saved', lines: [['Report ID', saved.id], ['Report file hash (SHA-256)', saved.hash], ['Made on', saved.madeOn], ['Made by (MAC address)', saved.mac], ['Saved as', saved.path]] }
      : { name: 'Report not saved yet', lines: [['Next step', 'Press "Save PDF" and choose a folder']] };
    showResults('PDF report', [first, ...recordRows(data)],
      saved ? `Report ID ${saved.id}. "Trace report" at the top tells who made it and when.` : `${data.records.length} file(s) hashed.`,
      [...(saved ? [['Show in folder', () => window.api.showReport(saved.path)]] : []),
        ['Save PDF', () => save('pdf')], ['Save HTML', () => save('html')]]);
  };
  show(null);
  await save(format);
}

async function runDetails(files, full = false) {
  const rows = [];
  showJob('Reading file details...');
  for (const [i, item] of files.entries()) {
    if (cancelled) break;
    setProgress(i / files.length, `Reading file details ${i + 1} of ${files.length}`);
    const meta = await window.api.fileMetadata(item.file.path, full);
    rows.push({ name: itemName(item), lines: meta.success ? meta.rows : [], error: meta.success ? undefined : meta.error });
  }
  endJob();
  showResults(full ? 'Full metadata' : 'File details', rows, 'Only what is really stored in each file or on this disk is listed.',
    [[full ? 'Short details' : 'Full metadata', () => runDetails(files, !full)]]);
}

async function runTrace() {
  const traced = await window.api.traceReport();
  if (!traced.success) return traced.error && alert('Error: ' + traced.error);
  document.getElementById('detectionPanel').style.display = 'block';
  showResults('Trace report', [{ name: traced.name, lines: [['Result', traced.status], ...traced.rows] }], traced.status);
}

// Each entry's hash covers the previous one, so any edit breaks the chain
const chainHash = (previous, e) =>
  sha256Bytes(textBytes(JSON.stringify([previous, e.index, e.file, e.size, e.sha256])));

async function verifyChain(current) {
  const opened = await window.api.openJSON();
  if (!opened.success) return opened.error && alert('Error: ' + opened.error);
  const chain = opened.data?.chain;
  if (!Array.isArray(chain)) return alert('This is not an audit chain file');

  const problems = [];
  let previous = '0'.repeat(64);
  for (const entry of chain) {
    if (entry.previous !== previous || entry.hash !== await chainHash(previous, entry)) {
      problems.push(['Chain broken', `entry ${entry.index} (${entry.file}) was edited`]);
    }
    previous = entry.hash;
  }
  if (chain.length && opened.data.head !== previous) problems.push(['Chain broken', 'entries were added or removed at the end']);

  const now = new Map(current.map(e => [e.name, e.hash]));
  chain.forEach(entry => {
    if (!now.has(entry.file)) problems.push(['Missing', entry.file]);
    else if (now.get(entry.file) !== entry.sha256) problems.push(['Changed', entry.file]);
    now.delete(entry.file);
  });
  now.forEach((hash, name) => problems.push(['New file', name]));

  showResults('Audit Verification', [problems.length
    ? { name: `❌ ${problems.length} problem(s) found`, lines: problems.slice(0, 200), all: problems }
    : { name: '✅ Chain is intact and every file is unchanged', lines: [['Entries', String(chain.length)]] }],
    'Compared the saved chain with the files selected now',
    [['Verify another chain', () => verifyChain(current)]]);
}

async function runAuditChain(files) {
  const entries = await hashEntries(files);
  if (!entries || !requireAll(entries, 'Audit Chain')) return;

  const chain = [];
  let previous = '0'.repeat(64);
  for (const [index, e] of entries.entries()) {
    const link = { index, file: e.name, size: e.size, sha256: e.hash, previous };
    previous = link.hash = await chainHash(previous, link);
    chain.push(link);
  }
  const content = JSON.stringify({ createdAt: new Date().toISOString(), head: previous, chain }, null, 2);

  showResults('Audit Chain', [
    { name: '🔗 Chain head', lines: [['HEAD', previous]] },
    ...chain.map(c => ({ name: `#${c.index} ${c.file}`, lines: [['SHA256', c.sha256], ['Link', c.hash]] }))
  ], `${chain.length} link(s). Save it now, verify later to see what changed.`,
    [['Save chain', () => saveText('audit-chain.json', 'json', content)], ['Verify saved chain', () => verifyChain(entries)]]);
}

// ---------- Verify against a known checksum ----------
const HASH_BY_LENGTH = { 8: ['crc32', 'xxh32'], 32: ['md5'], 40: ['sha1'], 64: ['sha256', 'sha3', 'blake3'], 96: ['sha384'], 128: ['sha512'] };
const HASH_LABEL = Object.fromEntries(QUICK_LIST);

// Understands "<hash>  name", "<hash> *name", "SHA256 (name) = <hash>" and a bare hash
function parseChecksums(text) {
  const entries = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    let m = line.match(/^[A-Za-z0-9-]+\s*\((.+)\)\s*=\s*([0-9a-fA-F]+)$/);
    if (m) { entries.push({ name: m[1], hash: m[2].toLowerCase() }); continue; }
    m = line.match(/^([0-9a-fA-F]+)(?:\s+[*]?(.+))?$/);
    if (m && HASH_BY_LENGTH[m[1].length]) entries.push({ name: m[2] || null, hash: m[1].toLowerCase() });
  }
  return entries;
}

function askChecksums() {
  return new Promise(resolve => {
    const dialog = document.getElementById('verifyDialog');
    const box = document.getElementById('verifyText');
    const picker = document.getElementById('verifyFile');
    box.value = '';
    dialog.returnValue = '';
    dialog.querySelector('form').onsubmit = () => dialog.returnValue = 'ok';
    document.getElementById('verifyLoadBtn').onclick = () => picker.click();
    picker.onchange = async () => {
      if (picker.files[0]) box.value = await picker.files[0].text();
      picker.value = '';
    };
    dialog.onclose = () => resolve(dialog.returnValue === 'ok' ? box.value : null);
    dialog.showModal();
    box.focus();
  });
}

const baseName = p => String(p).split(/[\\/]/).pop().toLowerCase();

async function runVerify(files) {
  const text = await askChecksums();
  if (text === null) return;
  const entries = parseChecksums(text);
  if (!entries.length) { alert('No valid checksum found. Paste a hash or a checksum list.'); return; }

  const algorithms = [...new Set(entries.flatMap(e => HASH_BY_LENGTH[e.hash.length]))];
  const outcome = await hashFiles(files, algorithms, 1);
  if (!outcome) return;

  const named = entries.filter(e => e.name);
  const rows = [];
  const used = new Set();
  outcome.results.forEach((r, i) => {
    if (!r) return;
    const name = itemName(files[i]);
    if (r.error) { rows.push({ name, lines: [], error: r.error }); return; }
    // a named entry for this file, otherwise every bare hash is a candidate
    const own = named.filter(e => baseName(e.name) === baseName(name));
    const candidates = own.length ? own : entries.filter(e => !e.name);
    if (!candidates.length) { rows.push({ name, lines: [['Status', 'No checksum listed for this file']] }); return; }
    own.forEach(e => used.add(e));
    const hit = candidates.find(e => HASH_BY_LENGTH[e.hash.length].some(a => r.hashes[a] === e.hash));
    if (hit) {
      const a = HASH_BY_LENGTH[hit.hash.length].find(a => r.hashes[a] === hit.hash);
      rows.push({ name, lines: [['Status', 'MATCH ✔'], ['Algorithm', HASH_LABEL[a]], ['Hash', hit.hash]] });
    } else {
      const e = candidates[0];
      const a = HASH_BY_LENGTH[e.hash.length][0];
      rows.push({ name, lines: [['Status', 'MISMATCH ✘ (file is different or damaged)'], ['Expected', e.hash], ['Actual ' + HASH_LABEL[a], r.hashes[a]]] });
    }
  });
  const missing = named.filter(e => !used.has(e));
  missing.forEach(e => rows.push({ name: e.name, lines: [['Status', 'Listed in the checksum file but not selected here']] }));

  const ok = rows.filter(r => r.lines[0]?.[1] === 'MATCH ✔').length;
  const bad = rows.filter(r => String(r.lines[0]?.[1]).startsWith('MISMATCH')).length;
  showResults('Checksum verification', rows, `${ok} match, ${bad} mismatch, ${rows.length - ok - bad} other`);
}

const FEATURE_ACTIONS = {
  'file-details': runDetails,
  'hash-verify': runVerify,
  'hash-multi': runMultiAlgo,
  'hash-hmac': runHMAC,
  'hash-merkle': runMerkle,
  'perceptual-hash': runPerceptual,
  'duplicate-images': runImageDuplicates,
  'video-fingerprint': runVideoFingerprint,
  'compare-files': runCompare,
  'duplicate-detect': runDuplicates,
  'export-json': runExportJSON,
  'export-report': runReport,
  'chain-audit': runAuditChain
};
