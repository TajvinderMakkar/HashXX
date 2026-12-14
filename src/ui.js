// Interface helpers: toasts, theme, shortcuts, drop overlay, search box, text hash window

// ---------- Toasts (replace alert) ----------
function toast(message, kind = 'info') {
  const box = document.getElementById('toasts');
  const item = document.createElement('div');
  item.className = `toast ${kind}`;
  item.textContent = message;
  item.onclick = () => item.remove();
  box.appendChild(item);
  setTimeout(() => item.remove(), kind === 'error' ? 9000 : 2600);
}

// Native alert dialogs freeze the window; show a toast instead
window.alert = message => toast(String(message), /^error|failed|cannot|no files/i.test(message) ? 'error' : 'info');

// ---------- Theme ----------
const SVG = d => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px">${d}</svg>`;
const ICON_SUN = SVG('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>');
const ICON_MOON = SVG('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const button = document.getElementById('themeBtn');
  if (button) button.innerHTML = theme === 'light' ? ICON_MOON : ICON_SUN;
}
applyTheme(localStorage.getItem('theme') || 'dark');

// ---------- Opening files ----------
function browse(folder) {
  const input = document.getElementById('smartFileInput');
  if (folder) {
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
  } else {
    input.removeAttribute('webkitdirectory');
    input.removeAttribute('directory');
  }
  input.value = '';
  input.click();
}

const inBrowser = () => document.getElementById('detectionPanel').style.display !== 'none';
const busy = () => document.getElementById('loadingOverlay').style.display !== 'none';
const typing = el => el && (el.matches('input:not([type=checkbox]), textarea, select') || el.isContentEditable);

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('browseFilesBtn').onclick = e => { e.stopPropagation(); browse(false); };
  document.getElementById('browseFolderBtn').onclick = e => { e.stopPropagation(); browse(true); };

  document.getElementById('themeBtn').onclick = () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    localStorage.setItem('theme', next);
    applyTheme(next);
  };
  document.getElementById('helpBtn').onclick = () => document.getElementById('helpDialog').showModal();
  
  // Settings: each change is saved at once; files already added stay
  const algoList = document.getElementById('defaultAlgosList');
  const refresh = () => { if (inBrowser()) suggestActions(); };
  document.getElementById('settingsBtn').onclick = async () => {
    algoList.innerHTML = QUICK_LIST.map(([key, label]) =>
      `<label><input type="checkbox" value="${key}"${settings.algorithms().includes(key) ? ' checked' : ''}> ${label}</label>`).join('');
    algoList.querySelectorAll('input').forEach(box => box.onchange = () => {
      box.checked = toggleAlgorithm(box.value, box.checked);
      refresh();
    });
    document.getElementById('settingRounds').value = String(settings.rounds());
    document.getElementById('includeMetadata').checked = settings.metadata();
    document.getElementById('masterHash').checked = settings.merkle();
    document.getElementById('settingsDialog').showModal();
    document.getElementById('systemInfoDisplay').textContent = await window.api.getMacAddress();
  };
  document.getElementById('settingRounds').onchange = e => { localStorage.setItem('rounds', e.target.value); refresh(); };
  document.getElementById('includeMetadata').onchange = e => localStorage.setItem('includeMetadata', e.target.checked);
  document.getElementById('masterHash').onchange = e => localStorage.setItem('masterHash', e.target.checked);
  document.getElementById('traceBtn').onclick = () => runTrace();
  applyTheme(localStorage.getItem('theme') || 'dark');

  const textDialog = document.getElementById('textDialog');
  const openTextHash = () => {
    textDialog.showModal();
    document.getElementById('textInput').focus();
  };
  // a click on the dark area outside a window closes it
  document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('mousedown', e => {
    if (e.target === dialog && dialog.id !== 'keyDialog' && dialog.id !== 'algoDialog') dialog.close();
  }));

  // ----- search box of the file list -----
  const search = document.getElementById('fileSearch');
  search.addEventListener('input', () => {
    searchText = search.value.trim().toLowerCase();
    rowLimit = 500;
    renderBrowser();
  });

  // ----- drop anywhere in the window -----
  const overlay = document.getElementById('dropOverlay');
  let depth = 0;
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', e => {
    if (!hasFiles(e)) return;
    depth++;
    overlay.classList.add('on');
  });
  window.addEventListener('dragleave', e => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) overlay.classList.remove('on');
  });
  window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', e => {
    depth = 0;
    overlay.classList.remove('on');
    if (hasFiles(e) && !e.defaultPrevented) { e.preventDefault(); handleDrop(e); }
  });
  overlay.addEventListener('drop', e => {
    depth = 0;
    overlay.classList.remove('on');
    handleDrop(e);
  });
  overlay.addEventListener('dragover', e => e.preventDefault());

  // ----- keyboard -----
  document.addEventListener('keydown', e => {
    const dialogOpen = document.querySelector('dialog[open]');
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape' && busy() && document.getElementById('jobControls').style.display !== 'none') {
      e.preventDefault();
      cancelHashing();
      return;
    }
    if (dialogOpen) return;
    if (ctrl && e.key.toLowerCase() === 'o') { e.preventDefault(); browse(e.shiftKey); return; }
    if (ctrl && e.key === 'Enter' && inBrowser() && !busy()) { e.preventDefault(); quickHash(); return; }
    if (typing(document.activeElement)) return;
    if (ctrl && e.key.toLowerCase() === 'a' && inBrowser()) { e.preventDefault(); selectAllHere(); return; }
    if (e.key === '/' && inBrowser()) { e.preventDefault(); search.focus(); return; }
    if (e.key === '?') { e.preventDefault(); document.getElementById('helpDialog').showModal(); }
  });
});
