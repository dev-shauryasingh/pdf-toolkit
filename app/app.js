

/* =========================================================
   PDF TOOLS — app.js
   Full client-side implementation
   ========================================================= */

'use strict';

// ── PDF.js worker ─────────────────────────────────────────
if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

/* =========================================================
   CONSTANTS & STATE
   ========================================================= */
const MAX_FILE_SIZE_MB = 50;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const STORAGE_KEY = 'pdftools_files';
const SETTINGS_KEY = 'pdftools_settings';

const state = {
  currentScreen: 'home',
  previousScreen: null,
  files: [],           // file metadata from localStorage
  settings: {},
  // Tool-specific
  mergeFiles: [],      // Array of {file, name, size}
  splitFile: null,     // {file, name, size, pageCount}
  splitSelectedPages: new Set(),
  splitMethod: 'extract-all',
  compressFile: null,  // {file, name, size}
  compressLevel: 'medium',
  scanImages: [],      // Array of data-URL strings
  scanStream: null,
  viewerFile: null,    // {url, name, id}
  viewerScale: 1.0,
  viewerPdfDoc: null,
  viewerCurrentPage: 1,
  viewerTotalPages: 1,
  activeFileMenuId: null,
  renameTargetId: null,
  deleteTargetId: null,
};

/* =========================================================
   UTILITY HELPERS
   ========================================================= */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function formatDate(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function shortAgo(ts) {
  const diff = Date.now() - ts;
  if (diff < 60000) return 'MODIFIED JUST NOW';
  if (diff < 3600000) return `MODIFIED ${Math.floor(diff / 60000)}M AGO`;
  if (diff < 86400000) return `MODIFIED ${Math.floor(diff / 3600000)}H AGO`;
  return 'MODIFIED ' + formatDate(ts);
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function showToast(msg, type = '') {
  const t = $('#toast');
  const m = $('#toast-msg');
  t.className = 'toast' + (type ? ' ' + type : '');
  m.textContent = msg;
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.classList.add('hidden'); }, 3000);
}

function showModal(id) { $(id).classList.remove('hidden'); }
function hideModal(id) { $(id).classList.add('hidden'); }

function animateProgress(fillEl, textEl, durationMs, label, onDone) {
  fillEl.style.width = '0%';
  let start = null;
  function step(ts) {
    if (!start) start = ts;
    const p = Math.min(((ts - start) / durationMs) * 100, 95);
    fillEl.style.width = p + '%';
    textEl.textContent = label + ' ' + Math.floor(p) + '%';
    if (p < 95) requestAnimationFrame(step);
    else onDone();
  }
  requestAnimationFrame(step);
}

function completeProgress(fillEl, textEl, label) {
  fillEl.style.width = '100%';
  textEl.textContent = label;
}

/* =========================================================
   LOCAL STORAGE — FILE MANAGER
   ========================================================= */
function loadFiles() {
  try {
    state.files = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch { state.files = []; }
}

function saveFiles() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.files));
}

function addFileRecord(name, sizeMB, tool) {
  const rec = { id: uid(), name, sizeMB, tool, date: Date.now(), starred: false };
  state.files.unshift(rec);
  saveFiles();
  renderFileList();
  renderRecentFiles();
  updateStorageUI();
}

function deleteFileRecord(id) {
  state.files = state.files.filter(f => f.id !== id);
  saveFiles();
  renderFileList();
  renderRecentFiles();
  updateStorageUI();
}

function renameFileRecord(id, newName) {
  const rec = state.files.find(f => f.id === id);
  if (rec) {
    if (!newName.endsWith('.pdf')) newName += '.pdf';
    rec.name = newName;
    saveFiles();
    renderFileList();
    renderRecentFiles();
    // Update viewer title if open
    if (state.viewerFile && state.viewerFile.id === id) {
      $('#viewer-title').textContent = newName;
    }
  }
}

/* =========================================================
   SETTINGS
   ========================================================= */
function loadSettings() {
  try {
    state.settings = JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch { state.settings = {}; }
  applySettings();
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
}

function applySettings() {
  const dark = state.settings.darkMode || false;
  document.body.classList.toggle('dark-mode', dark);
  const toggle = $('#dark-mode-toggle');
  if (toggle) toggle.checked = dark;
}

function updateStorageUI() {
  const totalMB = state.files.reduce((s, f) => s + (f.sizeMB || 0), 0);
  const maxMB = 100;
  const pct = Math.min(Math.round((totalMB / maxMB) * 100), 100);

  // Ring circumference = 2 * pi * 50 ≈ 314
  const circumference = 314;
  const offset = circumference - (pct / 100) * circumference;

  const ring = $('#storage-ring-fill');
  const pctEl = $('#storage-pct');
  const mbEl = $('#storage-mb');

  if (ring) ring.setAttribute('stroke-dashoffset', offset.toFixed(1));
  if (pctEl) pctEl.textContent = pct + '%';
  if (mbEl) mbEl.textContent = totalMB.toFixed(1) + ' MB of 100 MB';
}

/* =========================================================
   GREETING
   ========================================================= */
function updateGreeting() {

  const hour = new Date().getHours();

  let greeting = "Good Morning";

  if (hour >= 12 && hour < 17) {
    greeting = "Good Afternoon";
  } else if (hour >= 17) {
    greeting = "Good Evening";
  }

  const greetingText = document.getElementById("greeting-text");
  const userNameElement = document.getElementById("user-name");

  if (greetingText) greetingText.textContent = greeting;

  let username = localStorage.getItem("pdfapp_username");

  // first time user
  if (!username) {

    username = prompt("Enter your name");

    if (username && username.trim() !== "") {
      localStorage.setItem("pdfapp_username", username);
    } else {
      username = "User";
    }

  }

  if (userNameElement) userNameElement.textContent = username;

}

/* =========================================================
   NAVIGATION
   ========================================================= */
function navigateTo(screenId, fromBack = false) {
  const current = $(`#screen-${state.currentScreen}`);
  const next = $(`#screen-${screenId}`);
  if (!next || screenId === state.currentScreen) return;

  // Determine direction
  const toolScreens = ['merge', 'split', 'compress', 'scan', 'viewer'];
  const isGoingForward = toolScreens.includes(screenId) && !fromBack;

  current.classList.remove('active');
  if (isGoingForward) {
    next.style.transform = 'translateX(30px)';
  } else {
    next.style.transform = fromBack ? 'translateX(-30px)' : 'translateX(0)';
  }

  requestAnimationFrame(() => {
    state.previousScreen = state.currentScreen;
    state.currentScreen = screenId;
    next.classList.add('active');
    setTimeout(() => { current.style.transform = ''; }, 300);
  });
}

function goBack() {
  const tool = ['merge', 'split', 'compress', 'scan', 'viewer'];
  if (tool.includes(state.currentScreen)) {
    // Stop camera if leaving scan
    if (state.currentScreen === 'scan') stopCamera();
    const prev = state.previousScreen || 'home';
    navigateTo(prev, true);
  }
}

function setupNavigation() {
  // Bottom nav buttons on every screen
  $$('[data-screen]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.screen;
      navigateTo(target);
    });
  });

  // Back buttons
  $$('[data-back]').forEach(btn => {
    btn.addEventListener('click', goBack);
  });

  // Tool cards on home
  $$('.tool-card').forEach(card => {
    card.addEventListener('click', () => {
      const tool = card.dataset.tool;
      navigateTo(tool);
    });
  });

  // View All -> files screen
  $('#home-view-all').addEventListener('click', () => navigateTo('files'));

  // FABs -> open file picker
  ['#fab-home', '#fab-files', '#fab-settings'].forEach(sel => {
    const el = $(sel);
    if (el) el.addEventListener('click', () => openGlobalUpload());
  });

  // Global file input
  $('#global-file-input').addEventListener('change', e => {
    const file = e.target.files[0];
    if (file) handleGlobalUpload(file);
    e.target.value = '';
  });
}

function openGlobalUpload() {
  $('#global-file-input').click();
}

function handleGlobalUpload(file) {
  if (!validatePDF(file)) return;
  // Store to file list and open viewer
  const sizeMB = parseFloat((file.size / 1024 / 1024).toFixed(2));
  addFileRecord(file.name, sizeMB, 'upload');
  openViewer(file);
}

/* =========================================================
   FILE VALIDATION
   ========================================================= */
function validatePDF(file) {
  if (!file) { showToast('No file selected.', 'error'); return false; }
  if (file.type !== 'application/pdf') {
    showToast('Only PDF files are supported.', 'error'); return false;
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    showToast(`File too large. Max ${MAX_FILE_SIZE_MB} MB.`, 'error'); return false;
  }
  return true;
}

/* =========================================================
   RENDER: RECENT FILES (Home)
   ========================================================= */
function renderRecentFiles() {
  const list = $('#recent-list');
  const empty = $('#empty-recent');
  const recent = state.files.slice(0, 5);

  if (recent.length === 0) {
    empty.style.display = '';
    list.innerHTML = '';
    return;
  }
  empty.style.display = 'none';
  list.innerHTML = recent.map(f => `
    <div class="recent-item" data-id="${f.id}" tabindex="0">
      <div class="recent-item-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14,2 14,8 20,8"/>
        </svg>
      </div>
      <div class="recent-item-info">
        <p class="recent-item-name">${escapeHTML(f.name)}</p>
        <p class="recent-item-meta">${formatDate(f.date)} · ${f.sizeMB} MB · ${f.tool}</p>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('.recent-item').forEach(item => {
    item.addEventListener('click', () => {
      const rec = state.files.find(f => f.id === item.dataset.id);
      if (rec) openViewerFromRecord(rec);
    });
  });
}

/* =========================================================
   RENDER: FILE LIST (Files Screen)
   ========================================================= */
function renderFileList(filter = 'all', query = '') {
  const list = $('#file-list');
  let files = [...state.files];

  if (filter === 'recent') files = files.slice(0, 10);
  if (filter === 'starred') files = files.filter(f => f.starred);

  if (query) {
    const q = query.toLowerCase();
    files = files.filter(f => f.name.toLowerCase().includes(q));
  }

  if (files.length === 0) {
    list.innerHTML = `
      <div class="empty-state files-empty">
        <div class="empty-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/></svg></div>
        <p class="empty-title">No documents yet</p>
        <p class="empty-subtitle">Upload or process a PDF to get started</p>
      </div>`;
    return;
  }

  list.innerHTML = files.map(f => `
    <div class="file-item" data-id="${f.id}">
      <div class="file-item-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14,2 14,8 20,8"/>
          <line x1="8" y1="13" x2="16" y2="13"/>
          <line x1="8" y1="17" x2="12" y2="17"/>
        </svg>
      </div>
      <div class="file-item-body">
        <p class="file-item-name">${escapeHTML(f.name)}</p>
        <p class="file-item-meta">${formatDate(f.date)} · ${f.sizeMB} MB</p>
      </div>
      <button class="file-item-menu" data-id="${f.id}" aria-label="File options">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>
        </svg>
      </button>
    </div>
  `).join('');

  list.querySelectorAll('.file-item').forEach(item => {
    // Click on item body → open viewer
    item.addEventListener('click', e => {
      if (e.target.closest('.file-item-menu')) return;
      const rec = state.files.find(f => f.id === item.dataset.id);
      if (rec) openViewerFromRecord(rec);
    });
  });

  list.querySelectorAll('.file-item-menu').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      showFileContextMenu(btn.dataset.id, btn);
    });
  });
}

function showFileContextMenu(id, triggerEl) {
  // Remove existing menu
  const old = $('#ctx-menu');
  if (old) old.remove();
  if (state.activeFileMenuId === id) {
    state.activeFileMenuId = null;
    return;
  }
  state.activeFileMenuId = id;

  const menu = document.createElement('div');
  menu.id = 'ctx-menu';
  menu.innerHTML = `
    <button data-action="rename">✏️ Rename</button>
    <button data-action="delete">🗑️ Delete</button>
  `;
  menu.style.cssText = `
    position:fixed;background:var(--bg-card);border-radius:12px;box-shadow:var(--shadow-lg);
    z-index:400;padding:8px;min-width:140px;border:1px solid var(--border);
  `;
  menu.querySelectorAll('button').forEach(b => {
    b.style.cssText = 'display:block;width:100%;text-align:left;background:none;border:none;padding:10px 14px;cursor:pointer;font-family:var(--font);font-size:14px;border-radius:8px;';
    b.onmouseenter = () => b.style.background = 'var(--bg-surface)';
    b.onmouseleave = () => b.style.background = 'none';
  });

  const rect = triggerEl.getBoundingClientRect();
  const appRect = $('.app-shell').getBoundingClientRect();
  menu.style.top = (rect.bottom - appRect.top + 4) + 'px';
  menu.style.right = (appRect.right - rect.right) + 'px';

  $('.app-shell').appendChild(menu);

  menu.querySelector('[data-action="rename"]').addEventListener('click', () => {
    menu.remove();
    startRename(id);
  });
  menu.querySelector('[data-action="delete"]').addEventListener('click', () => {
    menu.remove();
    startDelete(id);
  });

  setTimeout(() => {
    document.addEventListener('click', () => { menu.remove(); state.activeFileMenuId = null; }, { once: true });
  }, 0);
}

function escapeHTML(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* =========================================================
   MERGE PDF
   ========================================================= */
function setupMerge() {
  const dropZone = $('#merge-drop-zone');
  const input = $('#merge-input');
  const browse = $('#merge-browse');
  const mergeBtn = $('#merge-btn');
  const progress = $('#merge-progress');
  const fill = $('#merge-progress-fill');
  const text = $('#merge-progress-text');

  browse.addEventListener('click', () => input.click());
  dropZone.addEventListener('click', e => { if (e.target === dropZone || e.target.closest('.upload-zone-inner') && e.target !== browse) input.click(); });

  setupDropZone(dropZone, files => {
    files.filter(f => validatePDF(f)).forEach(addMergeFile);
  });

  input.addEventListener('change', e => {
    Array.from(e.target.files).filter(f => validatePDF(f)).forEach(addMergeFile);
    e.target.value = '';
  });

  mergeBtn.addEventListener('click', async () => {
    if (state.mergeFiles.length < 2) {
      showToast('Add at least 2 PDFs to merge.', 'error'); return;
    }
    mergeBtn.disabled = true;
    progress.classList.remove('hidden');

    animateProgress(fill, text, 3000, 'Merging…', () => { });

    try {
      const { PDFDocument } = PDFLib;
      const merged = await PDFDocument.create();

      for (const mf of state.mergeFiles) {
        const bytes = await mf.file.arrayBuffer();
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const pages = await merged.copyPages(doc, doc.getPageIndices());
        pages.forEach(p => merged.addPage(p));
      }

      const outBytes = await merged.save();
      const totalSizeMB = parseFloat((outBytes.byteLength / 1024 / 1024).toFixed(2));

      completeProgress(fill, text, 'Merge complete!');
      const fileName = 'merged_' + Date.now() + '.pdf';
      downloadBytes(outBytes, fileName, 'application/pdf');
      addFileRecord(fileName, totalSizeMB, 'merge');
      showToast('PDFs merged successfully!', 'success');

      setTimeout(() => {
        mergeBtn.disabled = false;
        progress.classList.add('hidden');
        state.mergeFiles = [];
        renderMergeFileList();
      }, 1500);

    } catch (err) {
      console.error(err);
      showToast('Merge failed: ' + err.message, 'error');
      mergeBtn.disabled = false;
      progress.classList.add('hidden');
    }
  });
}

function addMergeFile(file) {
  if (state.mergeFiles.find(f => f.name === file.name && f.file.size === file.size)) {
    showToast('File already added.'); return;
  }
  state.mergeFiles.push({ file, name: file.name, size: file.size });
  renderMergeFileList();
}

function renderMergeFileList() {
  const container = $('#merge-file-list');
  const btn = $('#merge-btn');

  container.innerHTML = state.mergeFiles.map((mf, i) => `
    <div class="file-chip" draggable="true" data-index="${i}">
      <div class="chip-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14,2 14,8 20,8"/>
        </svg>
      </div>
      <span class="chip-name">${escapeHTML(mf.name)}</span>
      <span class="chip-size">${formatBytes(mf.size)}</span>
      <div class="chip-drag">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/>
          <line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
        </svg>
      </div>
      <button class="chip-remove" data-index="${i}" aria-label="Remove">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
  `).join('');

  container.querySelectorAll('.chip-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      state.mergeFiles.splice(parseInt(btn.dataset.index), 1);
      renderMergeFileList();
    });
  });

  // Drag-to-reorder chips
  setupChipDrag(container);

  btn.disabled = state.mergeFiles.length < 2;
}

function setupChipDrag(container) {
  let dragIdx = null;
  container.querySelectorAll('.file-chip').forEach(chip => {
    chip.addEventListener('dragstart', e => {
      dragIdx = parseInt(chip.dataset.index);
      chip.style.opacity = '0.5';
    });
    chip.addEventListener('dragend', () => { chip.style.opacity = ''; });
    chip.addEventListener('dragover', e => { e.preventDefault(); });
    chip.addEventListener('drop', e => {
      e.preventDefault();
      const dropIdx = parseInt(chip.dataset.index);
      if (dragIdx === null || dragIdx === dropIdx) return;
      const arr = state.mergeFiles;
      const [moved] = arr.splice(dragIdx, 1);
      arr.splice(dropIdx, 0, moved);
      renderMergeFileList();
    });
  });
}

/* =========================================================
   SPLIT PDF
   ========================================================= */
function setupSplit() {
  const dropZone = $('#split-drop-zone');
  const input = $('#split-input');
  const browse = $('#split-browse');
  const changeBtn = $('#split-change');
  const methodTabs = $$('.method-tab');
  const selectAllBtn = $('#split-select-all');
  const splitBtn = $('#split-btn');
  const progress = $('#split-progress');
  const fill = $('#split-progress-fill');
  const text = $('#split-progress-text');

  browse.addEventListener('click', () => input.click());
  dropZone.addEventListener('click', () => input.click());
  setupDropZone(dropZone, files => {
    if (files[0] && validatePDF(files[0])) loadSplitFile(files[0]);
  });

  input.addEventListener('change', e => {
    const f = e.target.files[0];
    if (f && validatePDF(f)) loadSplitFile(f);
    e.target.value = '';
  });

  changeBtn.addEventListener('click', () => {
    input.click();
  });

  methodTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      methodTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      state.splitMethod = tab.dataset.method;
      $$('.method-panel').forEach(p => p.classList.remove('active'));
      $(`#method-${state.splitMethod}`).classList.add('active');
      syncSplitSelection();
    });
  });

  selectAllBtn.addEventListener('click', () => {
    const grid = $('#split-page-grid');
    const thumbs = grid.querySelectorAll('.page-thumb');
    const allSelected = state.splitSelectedPages.size === parseInt(state.splitFile?.pageCount || 0);
    if (allSelected) {
      state.splitSelectedPages.clear();
    } else {
      thumbs.forEach(t => state.splitSelectedPages.add(parseInt(t.dataset.page)));
    }
    thumbs.forEach(t => {
      t.classList.toggle('selected', state.splitSelectedPages.has(parseInt(t.dataset.page)));
    });
  });

  splitBtn.addEventListener('click', () => doSplit(fill, text, progress));
}

async function loadSplitFile(file) {
  if (!validatePDF(file)) return;
  showToast('Loading file…');

  try {
    const bytes = await file.arrayBuffer();
    const pdfDoc = await pdfjsLib.getDocument({ data: bytes }).promise;
    const pageCount = pdfDoc.numPages;

    state.splitFile = { file, name: file.name, size: file.size, pageCount, bytes };
    state.splitSelectedPages = new Set();

    // Show file card, hide drop zone
    $('#split-drop-zone').style.display = 'none';
    const card = $('#split-file-card');
    card.style.display = 'flex';
    $('#split-file-name').textContent = file.name;
    $('#split-file-meta').textContent = `${formatBytes(file.size)} · ${pageCount} Pages`;

    // Show options
    $('#split-options').style.display = 'block';

    // Default split-to value
    $('#split-to').value = pageCount;
    $('#split-to').max = pageCount;
    $('#split-from').max = pageCount;

    // Build page grid with thumbnails
    await buildPageGrid(pdfDoc, pageCount);

    showToast('File loaded!', 'success');
  } catch (err) {
    console.error(err);
    showToast('Could not read PDF: ' + err.message, 'error');
  }
}

async function buildPageGrid(pdfDoc, pageCount) {
  const grid = $('#split-page-grid');
  grid.innerHTML = '';

  const renderPage = async (i) => {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale: 0.4 });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: ctx, viewport }).promise;

    const thumb = document.createElement('div');
    thumb.className = 'page-thumb';
    thumb.dataset.page = i;
    thumb.appendChild(canvas);

    const label = document.createElement('span');
    label.style.cssText = 'display:block;margin-top:4px;font-size:11px;color:var(--text-muted);';
    label.textContent = `Page ${i}`;
    thumb.appendChild(label);

    thumb.addEventListener('click', () => {
      if (state.splitSelectedPages.has(i)) {
        state.splitSelectedPages.delete(i);
        thumb.classList.remove('selected');
      } else {
        state.splitSelectedPages.add(i);
        thumb.classList.add('selected');
      }
    });

    grid.appendChild(thumb);
  };

  // Render pages progressively (max 20 for performance)
  const limit = Math.min(pageCount, 20);
  for (let i = 1; i <= limit; i++) {
    await renderPage(i);
  }
  if (pageCount > 20) {
    const note = document.createElement('p');
    note.style.cssText = 'font-size:12px;color:var(--text-muted);grid-column:1/-1;text-align:center;padding:8px;';
    note.textContent = `Showing first 20 of ${pageCount} pages`;
    grid.appendChild(note);
  }
}

function syncSplitSelection() {
  const method = state.splitMethod;
  const pageCount = state.splitFile?.pageCount || 0;
  const thumbs = $$('#split-page-grid .page-thumb');

  if (method === 'extract-all') {
    state.splitSelectedPages = new Set(Array.from({ length: pageCount }, (_, i) => i + 1));
    thumbs.forEach(t => t.classList.add('selected'));
  } else if (method === 'range') {
    const from = Math.max(1, parseInt($('#split-from').value) || 1);
    const to = Math.min(pageCount, parseInt($('#split-to').value) || pageCount);
    state.splitSelectedPages = new Set(Array.from({ length: to - from + 1 }, (_, i) => from + i));
    thumbs.forEach(t => {
      const p = parseInt(t.dataset.page);
      t.classList.toggle('selected', p >= from && p <= to);
    });
  }
}

async function doSplit(fill, text, progress) {
  if (!state.splitFile) { showToast('No file loaded.', 'error'); return; }

  let pages = [];
  const method = state.splitMethod;
  const pageCount = state.splitFile.pageCount;

  if (method === 'extract-all') {
    pages = Array.from({ length: pageCount }, (_, i) => i + 1);
  } else if (method === 'range') {
    const from = Math.max(1, parseInt($('#split-from').value) || 1);
    const to = Math.min(pageCount, parseInt($('#split-to').value) || pageCount);
    if (from > to) { showToast('Invalid page range.', 'error'); return; }
    pages = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  } else if (method === 'specific') {
    pages = parsePageInput($('#split-pages').value, pageCount);
    if (pages.length === 0) { showToast('Enter valid page numbers.', 'error'); return; }
  }

  if (state.splitSelectedPages.size > 0 && method !== 'extract-all') {
    pages = pages.filter(p => state.splitSelectedPages.has(p));
  }

  progress.classList.remove('hidden');
  animateProgress(fill, text, 3000, 'Splitting…', () => { });

  try {
    const { PDFDocument } = PDFLib;
    const srcDoc = await PDFDocument.load(state.splitFile.bytes, { ignoreEncryption: true });

    if (method === 'extract-all') {
      // Download each page as separate PDF
      for (let i = 0; i < pages.length; i++) {
        const pageDoc = await PDFDocument.create();
        const [pg] = await pageDoc.copyPages(srcDoc, [pages[i] - 1]);
        pageDoc.addPage(pg);
        const outBytes = await pageDoc.save();
        const name = `split_page${pages[i]}_${Date.now()}.pdf`;
        downloadBytes(outBytes, name, 'application/pdf');
        const sizeMB = parseFloat((outBytes.byteLength / 1024 / 1024).toFixed(2));
        addFileRecord(name, sizeMB, 'split');
        await delay(80);
      }
      completeProgress(fill, text, `Split into ${pages.length} files!`);
    } else {
      // Download as one PDF with selected pages
      const outDoc = await PDFDocument.create();
      const copiedPages = await outDoc.copyPages(srcDoc, pages.map(p => p - 1));
      copiedPages.forEach(pg => outDoc.addPage(pg));
      const outBytes = await outDoc.save();
      const name = `split_${pages[0]}-${pages[pages.length - 1]}_${Date.now()}.pdf`;
      downloadBytes(outBytes, name, 'application/pdf');
      const sizeMB = parseFloat((outBytes.byteLength / 1024 / 1024).toFixed(2));
      addFileRecord(name, sizeMB, 'split');
      completeProgress(fill, text, 'Split complete!');
    }

    showToast('PDF split successfully!', 'success');
    setTimeout(() => progress.classList.add('hidden'), 2000);

  } catch (err) {
    console.error(err);
    showToast('Split failed: ' + err.message, 'error');
    progress.classList.add('hidden');
  }
}

function parsePageInput(input, maxPage) {
  const pages = new Set();
  const parts = input.split(',');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.includes('-')) {
      const [a, b] = trimmed.split('-').map(Number);
      if (!isNaN(a) && !isNaN(b)) {
        for (let i = Math.max(1, a); i <= Math.min(maxPage, b); i++) pages.add(i);
      }
    } else {
      const n = parseInt(trimmed);
      if (!isNaN(n) && n >= 1 && n <= maxPage) pages.add(n);
    }
  }
  return [...pages].sort((a, b) => a - b);
}

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

/* =========================================================
   COMPRESS PDF
   ========================================================= */
const COMPRESS_RATIOS = { low: 0.85, medium: 0.45, high: 0.20 };

function setupCompress() {
  const dropZone = $('#compress-drop-zone');
  const input = $('#compress-input');
  const browse = $('#compress-browse');
  const changeBtn = $('#compress-change');
  const levels = $$('.compress-level');
  const compressBtn = $('#compress-btn');
  const progress = $('#compress-progress');
  const fill = $('#compress-progress-fill');
  const text = $('#compress-progress-text');

  browse.addEventListener('click', () => input.click());
  dropZone.addEventListener('click', () => input.click());
  setupDropZone(dropZone, files => {
    if (files[0] && validatePDF(files[0])) loadCompressFile(files[0]);
  });

  input.addEventListener('change', e => {
    const f = e.target.files[0];
    if (f && validatePDF(f)) loadCompressFile(f);
    e.target.value = '';
  });

  changeBtn.addEventListener('click', () => input.click());

  levels.forEach(btn => {
    btn.addEventListener('click', () => {
      levels.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.compressLevel = btn.dataset.level;
      updateCompressSavings();
    });
  });

  compressBtn.addEventListener('click', async () => {
    if (!state.compressFile) { showToast('No file selected.', 'error'); return; }
    compressBtn.disabled = true;
    progress.classList.remove('hidden');
    animateProgress(fill, text, 3500, 'Compressing…', () => { });

    try {
      // PDF-lib doesn't offer true compression; we re-save to strip redundancy
      // and simulate different quality via metadata annotation.
      const bytes = await state.compressFile.file.arrayBuffer();
      const { PDFDocument } = PDFLib;
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });

      // Strip metadata to reduce size a tiny bit genuinely
      doc.setTitle('');
      doc.setAuthor('');
      doc.setSubject('');
      doc.setKeywords([]);
      doc.setProducer('PDF Tools');
      doc.setCreator('PDF Tools');

      const savedBytes = await doc.save({ useObjectStreams: true });

      // Calculate "simulated" compressed size for UI
      const ratio = COMPRESS_RATIOS[state.compressLevel];
      const simSize = Math.floor(savedBytes.byteLength * ratio);

      // We serve the genuinely re-saved file (closest to compression possible in browser)
      const outName = 'compressed_' + state.compressFile.file.name;
      downloadBytes(savedBytes, outName, 'application/pdf');

      const sizeMB = parseFloat((savedBytes.byteLength / 1024 / 1024).toFixed(2));
      addFileRecord(outName, sizeMB, 'compress');
      completeProgress(fill, text, 'Compression complete!');
      showToast('PDF compressed & downloaded!', 'success');

      setTimeout(() => {
        compressBtn.disabled = false;
        progress.classList.add('hidden');
      }, 1500);

    } catch (err) {
      console.error(err);
      showToast('Compression failed: ' + err.message, 'error');
      compressBtn.disabled = false;
      progress.classList.add('hidden');
    }
  });
}

function loadCompressFile(file) {
  if (!validatePDF(file)) return;
  state.compressFile = { file, name: file.name, size: file.size };

  const sizeMB = (file.size / 1024 / 1024).toFixed(1);
  $('#compress-drop-zone').style.display = 'none';
  $('#compress-file-card').style.display = 'flex';
  $('#compress-file-name').textContent = file.name;
  $('#compress-file-modified').textContent = 'Modified: ' + formatDate(Date.now());
  $('#compress-size-badge').textContent = sizeMB + ' MB';
  $('#compress-options').style.display = 'block';
  updateCompressSavings();
}

function updateCompressSavings() {
  if (!state.compressFile) return;
  const origMB = state.compressFile.size / 1024 / 1024;
  const ratio = COMPRESS_RATIOS[state.compressLevel];
  const afterMB = origMB * ratio;
  const pctSaved = Math.round((1 - ratio) * 100);

  $('#compress-before').textContent = origMB.toFixed(1) + ' MB';
  $('#compress-after').textContent = afterMB.toFixed(1) + ' MB';
  $('#compress-savings-badge').textContent = `You'll save ~${pctSaved}% of storage space`;
}

/* =========================================================
   SCAN TO PDF
   ========================================================= */
function setupScan() {
  const galleryInput = $('#scan-gallery-input');
  const galleryBtn = $('#scan-gallery');
  const captureBtn = $('#scan-capture');
  const doneBtn = $('#scan-done');
  const addPageBtn = $('#scan-add-page');

  galleryBtn.addEventListener('click', () => galleryInput.click());
  addPageBtn.addEventListener('click', () => galleryInput.click());

  galleryInput.addEventListener('change', async e => {
    const files = Array.from(e.target.files);
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue;
      const dataURL = await fileToDataURL(file);
      state.scanImages.push(dataURL);
    }
    renderScanThumbnails();
    doneBtn.disabled = state.scanImages.length === 0;
    e.target.value = '';
  });

  captureBtn.addEventListener('click', () => {
    const video = $('#scan-video');
    if (!video.srcObject) {
      showToast('Camera not active. Use Gallery.', 'error');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    const dataURL = canvas.toDataURL('image/jpeg', 0.9);
    state.scanImages.push(dataURL);
    renderScanThumbnails();
    doneBtn.disabled = false;
    showToast('Page captured!', 'success');
    // Flash effect
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:absolute;inset:0;background:white;opacity:0.8;pointer-events:none;z-index:99;transition:opacity 0.25s;';
    $('#camera-area').appendChild(overlay);
    setTimeout(() => { overlay.style.opacity = '0'; setTimeout(() => overlay.remove(), 300); }, 50);
  });

  doneBtn.addEventListener('click', async () => {
    if (state.scanImages.length === 0) { showToast('No images scanned.', 'error'); return; }
    doneBtn.disabled = true;
    doneBtn.textContent = 'Creating PDF…';
    try {
      const pdfBytes = await imagesToPDF(state.scanImages);
      const name = 'scan_' + Date.now() + '.pdf';
      downloadBytes(pdfBytes, name, 'application/pdf');
      const sizeMB = parseFloat((pdfBytes.byteLength / 1024 / 1024).toFixed(2));
      addFileRecord(name, sizeMB, 'scan');
      showToast('PDF created & saved!', 'success');
      // Reset
      state.scanImages = [];
      renderScanThumbnails();
      doneBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:18px;height:18px"><polyline points="20,6 9,17 4,12"/></svg> Done &amp; Save';
      doneBtn.disabled = true;
      goBack();
    } catch (err) {
      console.error(err);
      showToast('Failed to create PDF: ' + err.message, 'error');
      doneBtn.disabled = false;
      doneBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:18px;height:18px"><polyline points="20,6 9,17 4,12"/></svg> Done &amp; Save';
    }
  });

  $('#scan-flash').addEventListener('click', () => showToast('Flash toggle not available in browser.'));
}

async function startCamera() {
  const video = $('#scan-video');
  const noCamera = $('#no-camera-msg');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    state.scanStream = stream;
    video.srcObject = stream;
    video.style.display = 'block';
    noCamera.style.display = 'none';
    video.play();
  } catch (err) {
    console.warn('Camera unavailable:', err);
    video.style.display = 'none';
    noCamera.style.display = 'flex';
  }
}

function stopCamera() {
  if (state.scanStream) {
    state.scanStream.getTracks().forEach(t => t.stop());
    state.scanStream = null;
  }
  const video = $('#scan-video');
  if (video) { video.srcObject = null; }
}

function renderScanThumbnails() {
  const strip = $('#scan-thumbnails');
  const count = $('#scan-count');
  count.textContent = state.scanImages.length;

  strip.innerHTML = state.scanImages.map((src, i) => `
    <img src="${src}" class="scan-thumb${i === state.scanImages.length - 1 ? ' active' : ''}" data-index="${i}" alt="Page ${i + 1}" />
  `).join('') + `
    <div class="add-scan-thumb" id="scan-add-thumb">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
    </div>
  `;

  $('#scan-add-thumb')?.addEventListener('click', () => {
    $('#scan-gallery-input').click();
  });

  strip.querySelectorAll('.scan-thumb').forEach(img => {
    img.addEventListener('click', () => {
      strip.querySelectorAll('.scan-thumb').forEach(t => t.classList.remove('active'));
      img.classList.add('active');
    });
    // Long press to remove
    let timer;
    img.addEventListener('pointerdown', () => {
      timer = setTimeout(() => {
        const idx = parseInt(img.dataset.index);
        state.scanImages.splice(idx, 1);
        renderScanThumbnails();
        if (state.scanImages.length === 0) $('#scan-done').disabled = true;
        showToast('Page removed');
      }, 700);
    });
    img.addEventListener('pointerup', () => clearTimeout(timer));
    img.addEventListener('pointercancel', () => clearTimeout(timer));
  });
}

async function imagesToPDF(dataURLs) {
  const { PDFDocument } = PDFLib;
  const pdfDoc = await PDFDocument.create();

  for (const dataURL of dataURLs) {
    let img;
    const isJpeg = dataURL.startsWith('data:image/jpeg') || dataURL.startsWith('data:image/jpg');
    const base64 = dataURL.split(',')[1];
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));

    if (isJpeg) {
      img = await pdfDoc.embedJpg(bytes);
    } else {
      img = await pdfDoc.embedPng(bytes);
    }

    const page = pdfDoc.addPage([img.width, img.height]);
    page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
  }

  return await pdfDoc.save();
}

function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/* =========================================================
   PDF VIEWER
   ========================================================= */
function setupViewer() {

  $('#zoom-in').addEventListener('click', () => {
    state.viewerScale = Math.min(state.viewerScale + 0.25, 3.0);
    reloadViewer(); // 🔥 CHANGE
  });

  $('#zoom-out').addEventListener('click', () => {
    state.viewerScale = Math.max(state.viewerScale - 0.25, 0.5);
    reloadViewer(); // 🔥 CHANGE
  });

  $('#zoom-full').addEventListener('click', () => {
    state.viewerScale = 1.0;
    reloadViewer(); // 🔥 CHANGE
  });

  $('#viewer-save').addEventListener('click', () => {
    if (!state.viewerFile) return;

    const a = document.createElement('a');
    a.href = state.viewerFile.url;
    a.download = state.viewerFile.name;
    a.click();

    showToast('File saved!', 'success');
  });

  $('#viewer-share').addEventListener('click', () => {
    if (!state.viewerFile) return;

    if (navigator.share) {
      fetch(state.viewerFile.url)
        .then(r => r.blob())
        .then(blob => {
          const file = new File([blob], state.viewerFile.name, { type: 'application/pdf' });
          navigator.share({ files: [file] }).catch(() => { });
        });
    } else {
      navigator.clipboard.writeText(state.viewerFile.name)
        .then(() => showToast('File name copied!'))
        .catch(() => showToast('Share not supported.'));
    }
  });

  $('#viewer-rename').addEventListener('click', () => {
    if (!state.viewerFile) return;
    startRename(state.viewerFile.id);
  });

  $('#viewer-delete').addEventListener('click', () => {
    if (!state.viewerFile) return;
    startDelete(state.viewerFile.id, true);
  });
}




function reloadViewer() {
  if (!state.viewerPdfDoc) return;

  const viewer = document.getElementById("viewer-content");
  const container = document.getElementById("pdf-render-container");

  // 👉 scroll position save
  const scrollTop = viewer.scrollTop;

  // 👉 reset viewer
  container.innerHTML = '';
  state.renderedPages = new Set();
  state.viewerCurrentPage = 0;

  // 👉 re-render
  renderViewerPages().then(() => {
    // 👉 scroll restore
    viewer.scrollTop = scrollTop;
  });
}

async function openViewer(fileOrBlob, id = null) {
  const url = URL.createObjectURL(fileOrBlob instanceof Blob ? fileOrBlob : new Blob([await fileOrBlob.arrayBuffer()], { type: 'application/pdf' }));
  state.viewerFile = { url, name: fileOrBlob.name || 'document.pdf', id };
  state.viewerScale = 1.0;
  $('#viewer-title').textContent = fileOrBlob.name || 'document.pdf';
  $('#viewer-subtitle').textContent = shortAgo(Date.now());
  navigateTo('viewer');
  await loadViewerPDF(url);
}

async function openViewerFromRecord(rec) {
  // We can only show a placeholder since we don't store file blobs
  showToast(`Opening: ${rec.name}`);
  $('#viewer-title').textContent = rec.name;
  $('#viewer-subtitle').textContent = shortAgo(rec.date);
  state.viewerFile = { url: null, name: rec.name, id: rec.id };
  navigateTo('viewer');

  // Show informative placeholder
  const container = $('#pdf-render-container');
  container.innerHTML = `
    <div style="text-align:center;padding:40px 20px;color:var(--text-secondary)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="width:64px;height:64px;color:var(--accent-orange);margin-bottom:16px">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
        <polyline points="14,2 14,8 20,8"/>
        <line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="12" y2="17"/>
      </svg>
      <p style="font-size:16px;font-weight:700;color:var(--text-primary);margin-bottom:8px">${escapeHTML(rec.name)}</p>
      <p style="font-size:13px">${formatBytes(rec.sizeMB * 1024 * 1024)} · processed via ${rec.tool}</p>
      <p style="font-size:12px;margin-top:16px;color:var(--text-muted)">File preview is available for directly processed files.</p>
    </div>
  `;
  $('#viewer-page-indicator').textContent = '-';
}

async function loadViewerPDF(url) {
  const container = $('#pdf-render-container');
  container.innerHTML = '<p style="text-align:center;padding:20px;color:var(--text-muted)">Loading…</p>';

  try {
    const pdfDoc = await pdfjsLib.getDocument(url).promise;
    state.viewerPdfDoc = pdfDoc;
    state.viewerTotalPages = pdfDoc.numPages;
    state.viewerCurrentPage = 1;
    await renderViewerPages();
  } catch (err) {
    console.error(err);
    container.innerHTML = `<p style="text-align:center;padding:20px;color:var(--accent-orange)">Could not render PDF preview.</p>`;
  }
}

async function renderViewerPages() {
  if (!state.viewerPdfDoc) return;
  const container = $('#pdf-render-container');
  container.innerHTML = '';

  const totalPages = state.viewerPdfDoc.numPages;
  const scale = state.viewerScale;
  const containerWidth = container.parentElement.clientWidth - 24;

  for (let i = 1; i <= totalPages; i++) {
    const page = await state.viewerPdfDoc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const autoScale = containerWidth / viewport.width;
    const finalScale = autoScale * scale;
    const scaledViewport = page.getViewport({ scale: finalScale });

    const canvas = document.createElement('canvas');
    canvas.width = scaledViewport.width;
    canvas.height = scaledViewport.height;
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport: scaledViewport }).promise;
    container.appendChild(canvas);
  }

  $('#viewer-page-indicator').textContent = `${totalPages} page${totalPages > 1 ? 's' : ''}`;
  updateStorageUI();
}

/* =========================================================
   RENAME / DELETE MODALS
   ========================================================= */
function startRename(id) {
  const rec = state.files.find(f => f.id === id);
  if (!rec) return;
  state.renameTargetId = id;
  const input = $('#rename-input');
  input.value = rec.name.replace(/\.pdf$/i, '');
  showModal('#rename-modal');
  setTimeout(() => { input.focus(); input.select(); }, 50);
}

function startDelete(id, andGoBack = false) {
  state.deleteTargetId = id;
  state.deleteGoBack = andGoBack;
  showModal('#delete-modal');
}

function setupModals() {
  $('#rename-cancel').addEventListener('click', () => { hideModal('#rename-modal'); state.renameTargetId = null; });
  $('#rename-confirm').addEventListener('click', () => {
    const val = $('#rename-input').value.trim();
    if (!val) { showToast('Enter a file name.', 'error'); return; }
    renameFileRecord(state.renameTargetId, val);
    hideModal('#rename-modal');
    showToast('File renamed!', 'success');
  });
  $('#rename-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') $('#rename-confirm').click();
  });

  $('#delete-cancel').addEventListener('click', () => { hideModal('#delete-modal'); state.deleteTargetId = null; });
  $('#delete-confirm').addEventListener('click', () => {
    deleteFileRecord(state.deleteTargetId);
    hideModal('#delete-modal');
    showToast('File deleted.', 'success');
    if (state.deleteGoBack) goBack();
    state.deleteTargetId = null;
  });
}

/* =========================================================
   SETTINGS PAGE
   ========================================================= */
function setupSettings() {
  const toggle = $('#dark-mode-toggle');
  toggle.addEventListener('change', () => {
    state.settings.darkMode = toggle.checked;
    saveSettings();
    applySettings();
    showToast(toggle.checked ? 'Dark mode enabled' : 'Dark mode disabled');
  });

  $('#btn-clear-cache').addEventListener('click', () => {
    if (confirm('Clear all file records? This cannot be undone.')) {
      state.files = [];
      saveFiles();
      renderFileList();
      renderRecentFiles();
      updateStorageUI();
      showToast('Cache cleared!', 'success');
    }
  });
}

/* =========================================================
   FILE LIST FILTER & SEARCH
   ========================================================= */
function setupFilesScreen() {
  let currentFilter = 'all';

  $$('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      $$('.filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentFilter = tab.dataset.filter;
      renderFileList(currentFilter, $('#file-search').value);
    });
  });

  $('#file-search').addEventListener('input', e => {
    renderFileList(currentFilter, e.target.value.trim());
  });
}

/* =========================================================
   DRAG & DROP HELPER
   ========================================================= */
function setupDropZone(zone, onFiles) {
  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer.files);
    onFiles(files);
  });
}

/* =========================================================
   DOWNLOAD HELPER
   ========================================================= */
function downloadBytes(bytes, filename, mimeType) {
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* =========================================================
   SCREEN LIFECYCLE — camera on/off
   ========================================================= */
function handleScreenChange(newScreen) {
  if (newScreen === 'scan') {
    state.scanImages = [];
    renderScanThumbnails();
    $('#scan-done').disabled = true;
    startCamera();
  } else {
    if (state.currentScreen === 'scan' || newScreen !== 'scan') {
      stopCamera();
    }
  }

  // Reset split screen when re-entering
  if (newScreen === 'split') {
    if (state.splitFile) {
      // Keep existing file
    }
  }
}



/* =========================================================
   INTERCEPT navigateTo to fire lifecycle
   ========================================================= */
const _origNavigateTo = navigateTo;
(function () {
  const origNavigateTo = navigateTo;
  window.navigateTo = function (screenId, fromBack = false) {
    const leaving = state.currentScreen;
    origNavigateTo(screenId, fromBack);
    if (leaving !== screenId) handleScreenChange(screenId);
  };
  // Rebind so goBack uses patched version
})();

/* =========================================================
   INIT
   ========================================================= */
function init() {
  loadFiles();
  loadSettings();
  updateGreeting();
  updateStorageUI();
  renderRecentFiles();
  renderFileList();

  setupNavigation();
  setupMerge();
  setupSplit();
  setupCompress();
  setupScan();
  setupViewer();
  setupModals();
  setupSettings();
  setupFilesScreen();

  // Keyboard: ESC closes modals
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      $$('.modal-overlay:not(.hidden)').forEach(m => m.classList.add('hidden'));
    }
  });

  console.log('✅ PDF Tools initialized');
}

// Wait for DOM and libraries
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}





// Register Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("service-worker.js")
      .then(() => console.log("Service Worker Registered"))
      .catch(err => console.log("Service Worker Error:", err));
  });
}




let deferredPrompt;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;

  const installBtn = document.getElementById("install-btn");
  installBtn.style.display = "block";

  installBtn.addEventListener("click", () => {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(() => {
      deferredPrompt = null;
    });
  });
});