// Build the HTML / PDF report
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const escapeHTML = value => String(value).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function reportHTML({ files, merkleRoot }) {
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const types = {};
  files.forEach(f => types[f.type] = (types[f.type] || 0) + 1);

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Hash Report</title>
<style>
  body { font-family: 'Segoe UI', sans-serif; margin: 32px; color: #1c2030; }
  h1 { margin-bottom: 4px; } .muted { color: #667; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
  th, td { border: 1px solid #ccd; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #eef0ff; } td { overflow-wrap: anywhere; } tr { page-break-inside: avoid; }
  code { font-family: Consolas, monospace; font-size: 11px; }
</style></head><body>
<h1>GPU Hasher Ultra: Hash Report</h1>
<p class="muted">Generated ${escapeHTML(new Date().toLocaleString())} on ${escapeHTML(os.hostname())}</p>
<p><b>${files.length}</b> file(s), <b>${total.toLocaleString()}</b> bytes. ${Object.entries(types).map(([t, n]) => `${escapeHTML(t)}: ${n}`).join(', ')}</p>
<p>Merkle root: <code>${escapeHTML(merkleRoot)}</code></p>
<table>
<tr><th style="width:30%">File</th><th style="width:10%">Type</th><th style="width:10%">Bytes</th><th>Hashes</th></tr>
${files.map(f => `<tr><td>${escapeHTML(f.file)}</td><td>${escapeHTML(f.type)}</td><td>${f.size}</td>
<td>${f.error ? escapeHTML(f.error) : `SHA-256 <code>${f.sha256}</code><br>MD5 <code>${f.md5}</code>`}</td></tr>`).join('\n')}
</table>
</body></html>`;
}

// PDF is printed from the same HTML in a hidden window
async function writePDF(BrowserWindow, html, target) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'hasher-report-'));
  const source = path.join(folder, 'report.html');
  const window = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await fs.writeFile(source, html, 'utf8');
    await window.loadFile(source);
    await fs.writeFile(target, await window.webContents.printToPDF({ printBackground: true, pageSize: 'A4' }));
  } finally {
    window.destroy();
    await fs.rm(folder, { recursive: true, force: true });
  }
}

module.exports = { reportHTML, writePDF };
