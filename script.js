/* ============================================================
   BookVault — bookmarks · favicons · splash · view motion
   ============================================================ */
'use strict';

const STORAGE_KEY = 'bookvault_data';
const SETTINGS_KEY = 'bookvault_settings';
const DRAFT_KEY = 'bookvault_bm_draft';
const ICON_CACHE_VERSION = 'google-favicon-v2';

const THEMES = [
  { id: 'amber', label: 'Ember', color: '#e8a020' },
  { id: 'iris', label: 'Iris', color: '#8b7cf7' },
  { id: 'jade', label: 'Jade', color: '#2ecf8a' },
  { id: 'rose', label: 'Rose', color: '#f0657a' },
  { id: 'sky', label: 'Sky', color: '#3ba8e8' },
  { id: 'paper', label: 'Paper', color: '#c4841a' },
];

function uid() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
}

function defaultData() {
  return {
    type: 'folder', id: 'root', name: 'root',
    children: [
      {
        type: 'folder', id: uid(), name: '工作', children: [
          { type: 'bookmark', id: uid(), name: 'GitHub', url: 'https://github.com', description: '代码托管与协作', createdAt: Date.now(), isFavorite: true, clickCount: 0, lastAccessed: null, favicon: null },
          { type: 'bookmark', id: uid(), name: 'Linear', url: 'https://linear.app', description: '项目管理', createdAt: Date.now(), isFavorite: false, clickCount: 0, lastAccessed: null, favicon: null },
          { type: 'bookmark', id: uid(), name: 'Vercel', url: 'https://vercel.com', description: '前端部署', createdAt: Date.now(), isFavorite: false, clickCount: 0, lastAccessed: null, favicon: null },
        ]
      },
      {
        type: 'folder', id: uid(), name: '设计', children: [
          { type: 'bookmark', id: uid(), name: 'Figma', url: 'https://figma.com', description: '协作设计工具', createdAt: Date.now(), isFavorite: true, clickCount: 0, lastAccessed: null, favicon: null },
          { type: 'bookmark', id: uid(), name: 'Dribbble', url: 'https://dribbble.com', description: '设计灵感', createdAt: Date.now(), isFavorite: false, clickCount: 0, lastAccessed: null, favicon: null },
        ]
      },
      {
        type: 'folder', id: uid(), name: '常用', children: [
          { type: 'bookmark', id: uid(), name: 'Google', url: 'https://google.com', description: '搜索引擎', createdAt: Date.now(), isFavorite: true, clickCount: 0, lastAccessed: null, favicon: null },
          { type: 'bookmark', id: uid(), name: 'YouTube', url: 'https://youtube.com', description: '视频平台', createdAt: Date.now(), isFavorite: false, clickCount: 0, lastAccessed: null, favicon: null },
          { type: 'bookmark', id: uid(), name: 'Wikipedia', url: 'https://wikipedia.org', description: '百科全书', createdAt: Date.now(), isFavorite: false, clickCount: 0, lastAccessed: null, favicon: null },
        ]
      }
    ]
  };
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultData();
    const parsed = JSON.parse(raw);
    migrateNode(parsed);
    return parsed;
  } catch {
    return defaultData();
  }
}

function migrateNode(node) {
  if (node.type === 'bookmark') {
    if (node.isFavorite === undefined) node.isFavorite = false;
    if (node.clickCount === undefined) node.clickCount = 0;
    if (node.lastAccessed === undefined) node.lastAccessed = null;
    if (node.favicon === undefined) node.favicon = null;
  }
  (node.children || []).forEach(migrateNode);
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.root));
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const s = raw ? JSON.parse(raw) : {};
    return {
      theme: s.theme || 'amber',
      appearance: s.appearance === 'light' ? 'light' : 'dark',
      capitalizeFirstLetter: !!s.capitalizeFirstLetter,
      iconCacheVersion: s.iconCacheVersion || '',
      showSplash: s.showSplash !== false,
      snowEnabled: s.snowEnabled !== false,
      clipboardAutoFill: !!s.clipboardAutoFill,
      sidebarCollapsed: !!s.sidebarCollapsed,
    };
  } catch {
    return {
      theme: 'amber',
      appearance: 'dark',
      capitalizeFirstLetter: false,
      iconCacheVersion: '',
      showSplash: true,
      snowEnabled: true,
      clipboardAutoFill: false,
      sidebarCollapsed: false,
    };
  }
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
}

function loadDraft() {
  try {
    const r = localStorage.getItem(DRAFT_KEY);
    return r ? JSON.parse(r) : null;
  } catch {
    return null;
  }
}

function saveDraft(d) {
  if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  else localStorage.removeItem(DRAFT_KEY);
}

const state = {
  root: loadData(),
  settings: loadSettings(),
  currentFolderId: 'root',
  currentView: 'folder',
  expandedIds: new Set(['root']),
  contextTarget: null,
  searchQuery: '',
  bookmarkDraft: loadDraft(),
  statsTab: 'all',
  drag: { sourceId: null, sourceType: null },
  bookmarksSinceLastSave: 0,
  transitioning: false,
  splashDone: false,
  depth: null,
  snow: null,
};

const $ = id => document.getElementById(id);
const folderTree = $('folder-tree');
const contentArea = $('content-area');
const emptyState = $('empty-state');
const breadcrumb = $('breadcrumb');
const searchInput = $('search-input');
const contextMenu = $('context-menu');
const modalOverlay = $('modal-overlay');
const modalTitle = $('modal-title');
const modalBody = $('modal-body');
const modalConfirm = $('modal-confirm');
const modalCancel = $('modal-cancel');
const modalClose = $('modal-close');
const settingsPanel = $('settings-panel');
const settingsOverlay = $('settings-overlay');

/* ══════════════════════════════════════════
   SPLASH — ASCII scrambling wordmark
══════════════════════════════════════════ */
const Splash = (() => {
  let CELL_SIZE = 8;
  let CELL_GAP = 2;
  let CELL_STEP = 10;
  const GRID_COLOR = '#171717';
  const CHAR_COLOR = '#dadada';
  const ASCII_CHARS = '.:+*#%@0369';
  const THRESHOLD = 0.5;
  const PUSH_RADIUS = 5;
  const PUSH_FORCE = 30;
  const SPRING = 0.025;
  const DAMPING = 0.5;

  const canvas = $('splash-canvas');
  const logoImg = $('splash-source');
  const splash = $('splash');
  if (!canvas || !logoImg || !splash) return { start() {}, stop() {}, enter() {} };

  const ctx = canvas.getContext('2d', { alpha: true });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  let cols = 0, rows = 0, cells = [];
  let raf = 0;
  let scrambleTimer = 0;
  let mouse = { col: -999, row: -999, isMoving: false };
  let idleTimer = null;
  let running = false;
  let entering = false;

  function setupCanvas() {
    CELL_SIZE = window.innerWidth < 768 ? 3 : 8;
    CELL_GAP = window.innerWidth < 768 ? 1 : 2;
    CELL_STEP = CELL_SIZE + CELL_GAP;
    cols = Math.floor(window.innerWidth / CELL_STEP);
    rows = Math.floor(window.innerHeight / CELL_STEP);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function sampleLogoIntoCells() {
    const rect = logoImg.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;
    const logoCols = Math.max(1, Math.ceil(rect.width / CELL_STEP));
    const logoRows = Math.max(1, Math.ceil(rect.height / CELL_STEP));
    const startCol = Math.floor(rect.left / CELL_STEP);
    const startRow = Math.floor(rect.top / CELL_STEP);

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = logoCols;
    sampleCanvas.height = logoRows;
    const sampleCtx = sampleCanvas.getContext('2d');
    sampleCtx.fillStyle = '#000';
    sampleCtx.fillRect(0, 0, logoCols, logoRows);
    sampleCtx.drawImage(logoImg, 0, 0, logoCols, logoRows);
    const { data } = sampleCtx.getImageData(0, 0, logoCols, logoRows);

    cells = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const inLogo =
          col >= startCol && col < startCol + logoCols &&
          row >= startRow && row < startRow + logoRows;
        let isLit = false;
        let char = ' ';
        if (inLogo) {
          const idx = ((row - startRow) * logoCols + (col - startCol)) * 4;
          const brightness =
            (data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114) / 255;
          isLit = brightness > THRESHOLD;
          char = isLit
            ? ASCII_CHARS[Math.min(ASCII_CHARS.length - 1, Math.floor(brightness * ASCII_CHARS.length))]
            : ' ';
        }
        cells.push({
          col, row, char, isLit,
          offsetX: 0, offsetY: 0, velX: 0, velY: 0,
        });
      }
    }
  }

  function renderFrame() {
    ctx.font = `${CELL_SIZE + 2}px monospace`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    ctx.fillStyle = GRID_COLOR;
    for (const { col, row } of cells) {
      ctx.fillRect(col * CELL_STEP, row * CELL_STEP, CELL_SIZE, CELL_SIZE);
    }

    ctx.fillStyle = CHAR_COLOR;
    for (const { col, row, char, isLit, offsetX, offsetY } of cells) {
      if (!isLit) continue;
      const x = (col + Math.round(offsetX)) * CELL_STEP;
      const y = (row + Math.round(offsetY)) * CELL_STEP;
      ctx.fillText(char, x + CELL_SIZE / 2, y);
    }
  }

  function updatePhysics() {
    const damp = entering ? 0.92 : DAMPING;
    for (const cell of cells) {
      if (!cell.isLit) continue;
      if (!entering && mouse.isMoving) {
        const dx = cell.col + cell.offsetX - mouse.col;
        const dy = cell.row + cell.offsetY - mouse.row;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < PUSH_RADIUS && dist > 0) {
          const force = (1 - dist / PUSH_RADIUS) ** 2 * PUSH_FORCE;
          cell.velX += (dx / dist) * force;
          cell.velY += (dy / dist) * force;
        }
      }
      // During exit, skip spring so glyphs keep flying outward
      if (!entering) {
        cell.velX += -cell.offsetX * SPRING;
        cell.velY += -cell.offsetY * SPRING;
      }
      cell.velX *= damp;
      cell.velY *= damp;
      cell.offsetX += cell.velX;
      cell.offsetY += cell.velY;
      if (!entering) {
        if (Math.abs(cell.offsetX) < 0.01 && Math.abs(cell.velX) < 0.01) cell.offsetX = cell.velX = 0;
        if (Math.abs(cell.offsetY) < 0.01 && Math.abs(cell.velY) < 0.01) cell.offsetY = cell.velY = 0;
      }
    }
  }

  function loop() {
    if (!running) return;
    updatePhysics();
    renderFrame();
    raf = requestAnimationFrame(loop);
  }

  function init() {
    setupCanvas();
    sampleLogoIntoCells();
    renderFrame();
  }

  function waitForLayout(cb) {
    requestAnimationFrame(() => requestAnimationFrame(cb));
  }

  async function readyLogo() {
    try {
      if (typeof logoImg.decode === 'function') await logoImg.decode();
    } catch { /* ignore */ }
    if (!logoImg.complete) {
      await new Promise(resolve => logoImg.addEventListener('load', resolve, { once: true }));
    }
  }

  function onMove(e) {
    mouse.col = e.clientX / CELL_STEP;
    mouse.row = e.clientY / CELL_STEP;
    mouse.isMoving = true;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { mouse.isMoving = false; }, 50);
  }

  function onLeave() {
    mouse.col = mouse.row = -999;
    mouse.isMoving = false;
  }

  function start() {
    if (running) return;
    running = true;
    entering = false;
    splash.hidden = false;
    splash.classList.remove('is-exiting', 'is-gone');

    const boot = () => {
      waitForLayout(() => {
        init();
        // Retry once if logo sampled empty (layout race)
        if (!cells.some(c => c.isLit)) {
          setTimeout(() => { if (running) init(); }, 80);
        }
        clearInterval(scrambleTimer);
        scrambleTimer = setInterval(() => {
          for (const cell of cells) {
            if (cell.isLit) cell.char = ASCII_CHARS[Math.floor(Math.random() * ASCII_CHARS.length)];
          }
          renderFrame();
        }, 50);
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(loop);
      });
    };

    readyLogo().then(boot);

    window.addEventListener('resize', init);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseleave', onLeave);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
    clearInterval(scrambleTimer);
    window.removeEventListener('resize', init);
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseleave', onLeave);
  }

  function enter() {
    if (entering || state.splashDone) return;
    entering = true;
    state.splashDone = true;

    for (const cell of cells) {
      if (!cell.isLit) continue;
      const angle = Math.random() * Math.PI * 2;
      const force = 4 + Math.random() * 10;
      cell.velX += Math.cos(angle) * force;
      cell.velY += Math.sin(angle) * force;
    }

    // Hold on splash after scatter so the exit doesn't feel snappy
    setTimeout(() => {
      splash.classList.add('is-exiting');
      const app = $('app');
      app.hidden = false;
      requestAnimationFrame(() => app.classList.add('is-ready'));
      document.body.classList.remove('boot');
      startSnowBackground();

      setTimeout(() => {
        stop();
        splash.classList.add('is-gone');
        splash.hidden = true;
      }, 820);
    }, 800);
  }

  return { start, stop, enter };
})();

/* ══════════════════════════════════════════
   TREE HELPERS
══════════════════════════════════════════ */
function findNodeById(id, node = state.root, parentArr = null) {
  if (node.id === id) return { node, parentArr };
  if (node.children) {
    for (const c of node.children) {
      const r = findNodeById(id, c, node.children);
      if (r) return r;
    }
  }
  return null;
}

function deleteNodeById(id) {
  function recurse(arr) {
    const i = arr.findIndex(c => c.id === id);
    if (i !== -1) { arr.splice(i, 1); return true; }
    for (const c of arr) if (c.children && recurse(c.children)) return true;
    return false;
  }
  recurse(state.root.children);
}

function isDescendant(ancestorId, nodeId) {
  const { node: anc } = findNodeById(ancestorId) || {};
  if (!anc) return false;
  function check(n) {
    return n.id === nodeId || (n.children || []).some(check);
  }
  return (anc.children || []).some(check);
}

function getBreadcrumb(targetId) {
  const path = [];
  function recurse(node) {
    if (node.id === targetId) { path.push(node); return true; }
    for (const c of (node.children || [])) {
      if (recurse(c)) { path.unshift(node); return true; }
    }
    return false;
  }
  recurse(state.root);
  return path;
}

function countChildren(folder) {
  if (!folder.children) return '空';
  const f = folder.children.filter(c => c.type === 'folder').length;
  const b = folder.children.filter(c => c.type === 'bookmark').length;
  const p = [];
  if (f) p.push(`${f} 文件夹`);
  if (b) p.push(`${b} 书签`);
  return p.join('，') || '空';
}

function getAllBookmarks(node = state.root) {
  const result = [];
  function recurse(n) {
    if (n.type === 'bookmark') result.push(n);
    (n.children || []).forEach(recurse);
  }
  recurse(node);
  return result;
}

function moveNode(dragId, targetId, position) {
  if (dragId === targetId) return false;
  if (position === 'into' && isDescendant(dragId, targetId)) return false;
  const { node: dn, parentArr: dp } = findNodeById(dragId) || {};
  const { node: tn, parentArr: tp } = findNodeById(targetId) || {};
  if (!dn || !dp || !tn) return false;
  if (position === 'into') {
    const si = dp.indexOf(dn);
    if (si === -1) return false;
    dp.splice(si, 1);
    if (!tn.children) tn.children = [];
    tn.children.push(dn);
    return true;
  }
  const same = dp === tp;
  let ti = tp.indexOf(tn);
  if (ti === -1) return false;
  const si = dp.indexOf(dn);
  if (si === -1) return false;
  dp.splice(si, 1);
  if (same && si < ti) ti -= 1;
  if (position === 'after') ti += 1;
  tp.splice(ti, 0, dn);
  return true;
}

/* ══════════════════════════════════════════
   FAVICON
══════════════════════════════════════════ */
function normalizeBookmarkName(name) {
  if (!state.settings.capitalizeFirstLetter) return name;
  if (!name) return name;
  const first = name.charAt(0);
  if (/^[a-zA-Z]$/.test(first)) return first.toUpperCase() + name.slice(1);
  return name;
}

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getBookmarkDomain(node) {
  try {
    return new URL(node.url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

function getIconInitial(node) {
  const source = (node.name || getBookmarkDomain(node) || '?').trim();
  return source ? source[0].toUpperCase() : '?';
}

function fallbackIconDataUrl(node, size = 32) {
  const initial = getIconInitial(node);
  const colors = ['#e8a020', '#8b7cf7', '#2ecf8a', '#f0657a', '#3ba8e8', '#64748b'];
  const key = (node.url || node.name || '').split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const bg = colors[key % colors.length];
  const radius = Math.max(6, Math.round(size * 0.22));
  const fontSize = Math.max(12, Math.round(size * 0.48));
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <rect width="${size}" height="${size}" rx="${radius}" fill="${bg}"/>
      <text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle"
        font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="700" fill="#fff">${escHtml(initial)}</text>
    </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg.trim())}`;
}

function faviconSrc(node, size = 32) {
  if (node.favicon) return node.favicon;
  try {
    const domain = new URL(node.url).hostname;
    const requestSize = Math.max(size, 64);
    return `https://www.google.com/s2/favicons?sz=${requestSize}&domain_url=${encodeURIComponent(domain)}`;
  } catch {
    return '';
  }
}

function bookmarkIconModel(node, size = 32) {
  const fallbackSrc = fallbackIconDataUrl(node, Math.max(size, 32));
  const apiSrc = faviconSrc(node, size);
  return {
    src: node.favicon || apiSrc || fallbackSrc,
    fallbackSrc,
    isFallback: !node.favicon && !apiSrc,
    initial: getIconInitial(node),
  };
}

function showIconFallback(img) {
  if (!img) return;
  const fallbackSrc = img.dataset.fallbackSrc;
  if (fallbackSrc && img.src !== fallbackSrc) {
    img.src = fallbackSrc;
    img.classList.add('is-fallback-icon');
    img.style.display = '';
    const textFallback = img.nextElementSibling;
    if (textFallback) textFallback.style.display = 'none';
    return;
  }
  img.style.display = 'none';
  const textFallback = img.nextElementSibling;
  if (textFallback) textFallback.style.display = 'flex';
}
window.showIconFallback = showIconFallback;

async function fetchAndCacheFavicon(node, force = false) {
  if (!node || node.type !== 'bookmark') return;
  if (node.favicon && !force) return;

  let domain = '';
  try { domain = new URL(node.url).hostname; }
  catch { return; }

  const sources = [
    `https://www.google.com/s2/favicons?sz=128&domain_url=${encodeURIComponent(domain)}`,
    `https://icons.duckduckgo.com/ip3/${domain}.ico`,
  ];

  for (const url of sources) {
    try {
      const resp = await fetch(url, { mode: 'cors' });
      if (!resp.ok) continue;
      const blob = await resp.blob();
      if (blob.size < 80) continue;

      const imageDataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => resolve(e.target.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const isValid = await new Promise(resolve => {
        const img = new Image();
        img.onload = () => resolve(img.naturalWidth >= 12 && img.naturalHeight >= 12);
        img.onerror = () => resolve(false);
        img.src = imageDataUrl;
      });
      if (!isValid) continue;

      node.favicon = imageDataUrl;
      saveData();
      document.querySelectorAll(
        `.card-bookmark[data-id="${node.id}"] .favicon-wrap img,
         .card-featured[data-id="${node.id}"] .card-featured-favicon img,
         .stats-item[data-id="${node.id}"] .stats-item-favicon img`
      ).forEach(img => {
        img.src = node.favicon;
        img.classList.remove('is-fallback-icon');
        img.style.display = '';
        if (img.nextElementSibling) img.nextElementSibling.style.display = 'none';
      });
      return;
    } catch {
      /* try next source */
    }
  }
}

function warmFaviconCache(force = false) {
  const bookmarks = force
    ? getAllBookmarks()
    : getAllBookmarks().filter(b => !b.favicon);
  bookmarks.forEach((bm, i) => setTimeout(() => fetchAndCacheFavicon(bm, force), i * 220));
}

function clearAndRefreshFavicons() {
  const all = getAllBookmarks();
  const count = all.filter(b => b.favicon).length;
  all.forEach(bm => { bm.favicon = null; });
  saveData();
  renderAll(false);
  warmFaviconCache(true);
  showToast(`已刷新 ${count || all.length} 个网站图标`);
}

function resetLegacyFaviconCache() {
  if (state.settings.iconCacheVersion === ICON_CACHE_VERSION) return;
  getAllBookmarks().forEach(bm => { bm.favicon = null; });
  state.settings.iconCacheVersion = ICON_CACHE_VERSION;
  saveSettings();
  saveData();
}

/* ══════════════════════════════════════════
   THEME / SETTINGS
══════════════════════════════════════════ */
function applyTheme(id) {
  THEMES.forEach(t => document.body.classList.remove(`theme-${t.id}`));
  if (id !== 'amber') document.body.classList.add(`theme-${id}`);
  state.settings.theme = id;
  saveSettings();
  document.querySelectorAll('.theme-swatch').forEach(sw => {
    sw.classList.toggle('active', sw.dataset.theme === id);
  });
}

function applyAppearance(mode) {
  const light = mode === 'light';
  document.body.classList.toggle('appearance-light', light);
  state.settings.appearance = light ? 'light' : 'dark';
  saveSettings();
  const dial = $('appearance-dial');
  const dialText = $('appearance-dial-text');
  if (dial) {
    dial.dataset.active = light ? 'true' : 'false';
    dial.setAttribute('aria-pressed', light ? 'true' : 'false');
  }
  if (dialText) dialText.textContent = light ? 'LIGHT' : 'DARK';
  syncSnowForAppearance();
  if (state.splashDone && state.currentView === 'depth') {
    const frame = contentArea.querySelector('.module-frame');
    if (frame) {
      const appearance = light ? 'light' : 'dark';
      frame.src = `depth-embed.html?appearance=${appearance}`;
    }
  }
}

function renderThemeSwatches() {
  const c = $('theme-swatches');
  c.innerHTML = '';
  THEMES.forEach(t => {
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = 'theme-swatch' + (state.settings.theme === t.id ? ' active' : '');
    sw.dataset.theme = t.id;
    sw.title = t.label;
    sw.style.background = t.color;
    sw.innerHTML = `<span class="swatch-check"><svg width="12" height="12" viewBox="0 0 24 24" fill="none"><polyline points="20 6 9 17 4 12" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
    sw.addEventListener('click', () => applyTheme(t.id));
    c.appendChild(sw);
  });
}

function setClaySwitch(id, on) {
  const el = $(id);
  if (!el) return;
  el.dataset.state = on ? 'on' : 'off';
  el.setAttribute('aria-checked', on ? 'true' : 'false');
}

function openSettings() {
  renderThemeSwatches();
  setClaySwitch('switch-splash', state.settings.showSplash);
  setClaySwitch('switch-snow', state.settings.snowEnabled);
  setClaySwitch('switch-capitalize', state.settings.capitalizeFirstLetter);
  setClaySwitch('switch-clipboard', state.settings.clipboardAutoFill);
  applyAppearance(state.settings.appearance);
  BookVaultBackup?.getStatusAsync?.().then(updateBackupFolderStatus).catch(() => updateBackupFolderStatus());
  settingsPanel.hidden = false;
  settingsOverlay.hidden = false;
}

function closeSettings() {
  settingsPanel.hidden = true;
  settingsOverlay.hidden = true;
}

function wireClaySwitch(id, getter, setter) {
  const el = $(id);
  if (!el) return;
  const toggle = () => {
    const next = el.dataset.state !== 'on';
    setClaySwitch(id, next);
    setter(next);
  };
  el.addEventListener('click', toggle);
  el.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
  });
}

wireClaySwitch('switch-splash', () => state.settings.showSplash, v => {
  state.settings.showSplash = v;
  saveSettings();
});
wireClaySwitch('switch-snow', () => state.settings.snowEnabled, v => {
  state.settings.snowEnabled = v;
  saveSettings();
  syncSnowForAppearance();
});
wireClaySwitch('switch-capitalize', () => state.settings.capitalizeFirstLetter, v => {
  state.settings.capitalizeFirstLetter = v;
  saveSettings();
});
wireClaySwitch('switch-clipboard', () => state.settings.clipboardAutoFill, v => {
  applyClipboardAutoFill(v);
});

$('appearance-dial')?.addEventListener('click', () => {
  applyAppearance(state.settings.appearance === 'light' ? 'dark' : 'light');
});

$('btn-settings').addEventListener('click', e => {
  e.stopPropagation();
  settingsPanel.hidden ? openSettings() : closeSettings();
});
$('settings-close').addEventListener('click', closeSettings);
settingsOverlay.addEventListener('click', closeSettings);

$('btn-sidebar-toggle')?.addEventListener('click', e => {
  e.stopPropagation();
  applySidebarCollapsed(!state.settings.sidebarCollapsed);
});

/* ══════════════════════════════════════════
   STATS / EXPORT
══════════════════════════════════════════ */
function getStatsFiltered(tab) {
  const now = Date.now();
  const wk = 7 * 864e5;
  const mo = 30 * 864e5;
  const all = getAllBookmarks();
  let filtered = tab === 'week'
    ? all.filter(b => b.lastAccessed && now - b.lastAccessed <= wk)
    : tab === 'month'
      ? all.filter(b => b.lastAccessed && now - b.lastAccessed <= mo)
      : all.filter(b => b.clickCount > 0);
  filtered.sort((a, b) => b.clickCount - a.clickCount);
  return filtered;
}

function buildStatsList(listEl, tabBtns, tab) {
  if (tabBtns) tabBtns.forEach(b => b.classList.toggle('active', b.dataset.range === tab));
  const filtered = getStatsFiltered(tab);
  const maxCount = Math.max(1, ...filtered.map(b => b.clickCount || 0));

  listEl.innerHTML = '';
  if (!filtered.length) {
    listEl.innerHTML = `<div class="stats-empty"><strong>暂无访问记录</strong><span>打开书签后，这里会排行你的常用站点</span></div>`;
    return;
  }

  filtered.forEach((bm, i) => {
    const domain = getBookmarkDomain(bm);
    const icon = bookmarkIconModel(bm, 32);
    const pct = Math.round((bm.clickCount / maxCount) * 100);
    const div = document.createElement('div');
    div.className = 'stats-item' + (i < 3 ? ` rank-top rank-${i + 1}` : '');
    div.dataset.id = bm.id;
    div.style.setProperty('--delay', `${Math.min(i, 12) * 35}ms`);
    div.innerHTML = `
      <span class="stats-rank-num">${i + 1}</span>
      <div class="stats-item-favicon">
        <img class="${icon.isFallback ? 'is-fallback-icon' : ''}" src="${icon.src}" data-fallback-src="${icon.fallbackSrc}" alt="" onerror="showIconFallback(this)">
        <div class="favicon-fallback" style="display:none">${escHtml(icon.initial)}</div>
      </div>
      <div class="stats-item-info">
        <span class="stats-item-name">${escHtml(bm.name)}</span>
        <span class="stats-item-domain">${escHtml(domain)}</span>
        <div class="stats-bar"><i style="width:${pct}%"></i></div>
      </div>
      <span class="stats-item-count">${bm.clickCount}<small>次</small></span>`;
    listEl.appendChild(div);
  });
}

function cloneWithoutFavicons(node) {
  const clone = Object.assign({}, node);
  if (clone.favicon !== undefined) clone.favicon = null;
  if (clone.children) clone.children = clone.children.map(cloneWithoutFavicons);
  return clone;
}

function buildBundle() {
  // Keep localStorage in sync without re-entering schedule recursion loops
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.root));
  } catch { /* ignore */ }
  return {
    type: 'bookvault-bundle',
    version: 1,
    exportedAt: new Date().toISOString(),
    bookmarks: cloneWithoutFavicons(state.root),
    depth: state.depth?.exportData() || { type: 'bookvault-depth', days: {} },
  };
}

function applyBundlePayload(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.type === 'bookvault-bundle') {
    const okBm = importBookmarksTree(payload.bookmarks);
    const okDepth = importDepthPayload(payload.depth);
    return okBm || okDepth;
  }
  if (payload.type === 'folder' && payload.id === 'root') {
    return importBookmarksTree(payload);
  }
  if (payload.bookmarks && payload.bookmarks.type === 'folder') {
    return importBookmarksTree(payload.bookmarks);
  }
  return false;
}

async function restoreFromBackupIfNeeded() {
  const raw = localStorage.getItem(STORAGE_KEY);
  // Only hydrate when local storage is empty — avoid clobbering active edits
  if (raw) return false;
  if (!window.BookVaultBackup?.fetchLatest) return false;
  // Need folder handle + permission (may fail until user opens settings once)
  await BookVaultBackup.restoreHandle?.();
  const latest = await BookVaultBackup.fetchLatest();
  if (!latest) return false;
  if (!applyBundlePayload(latest)) return false;
  renderAll(false);
  warmFaviconCache();
  return true;
}

function importDepthPayload(payload) {
  if (!payload) return false;
  if (!state.depth && window.BookVaultDepth) {
    state.depth = BookVaultDepth.createDepth({});
  }
  if (state.depth?.importData(payload)) return true;
  try {
    localStorage.setItem('bookvault_depth_sessions', JSON.stringify(payload.days || payload));
    return true;
  } catch {
    return false;
  }
}

function importBookmarksTree(tree) {
  if (!tree || tree.type !== 'folder' || tree.id !== 'root') return false;
  migrateNode(tree);
  state.root = tree;
  state.currentFolderId = 'root';
  state.currentView = 'folder';
  saveData();
  return true;
}

async function doExport() {
  const result = await BookVaultBackup?.backupNow?.() || { ok: false };
  state.bookmarksSinceLastSave = 0;
  if (result.via === 'folder') {
    showToast(`已备份到文件夹：${result.name || ''}`);
  } else if (result.ok && result.via === 'download') {
    showToast(result.warning
      ? `已下载（${result.warning}）`
      : '未配置文件夹，已下载到浏览器默认下载目录');
  } else {
    showToast('备份失败', true);
  }
}

function updateBackupFolderStatus(info) {
  const status = $('backup-folder-status');
  const chip = $('backup-folder-chip');
  const data = info || BookVaultBackup?.getStatus?.() || {};
  if (!data.supported) {
    if (status) status.textContent = '当前浏览器不支持选择文件夹（请用 Chrome / Edge）。点击备份将下载到浏览器默认下载目录。';
    if (chip) chip.textContent = '仅浏览器下载';
    return;
  }
  if (data.linked || data.name) {
    if (status) status.textContent = `备份目录：${data.name}。点击「备份到文件夹」会把当前数据写入该目录（bookvault-latest.json）。`;
    if (chip) chip.textContent = data.name;
  } else {
    if (status) status.textContent = '先点「选择备份文件夹」选一个目录；之后点「备份到文件夹」就会存到那里。';
    if (chip) chip.textContent = '未配置文件夹';
  }
}

$('btn-export').addEventListener('click', () => { doExport(); });
$('btn-import').addEventListener('click', () => $('import-file-input').click());
$('btn-clear-favicons').addEventListener('click', clearAndRefreshFavicons);
$('btn-pick-backup-folder')?.addEventListener('click', async () => {
  try {
    await BookVaultBackup.pickFolder();
    updateBackupFolderStatus(await BookVaultBackup.getStatusAsync?.());
    showToast('备份文件夹已设置');
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    showToast(err?.message || '无法选择文件夹', true);
  }
});
$('btn-clear-backup-folder')?.addEventListener('click', async () => {
  await BookVaultBackup?.clearFolder?.();
  updateBackupFolderStatus(await BookVaultBackup.getStatusAsync?.());
  showToast('已清除文件夹配置');
});
$('import-file-input').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const parsed = JSON.parse(ev.target.result);

      if (parsed.type === 'bookvault-bundle') {
        const okBm = importBookmarksTree(parsed.bookmarks);
        const okDepth = importDepthPayload(parsed.depth);
        if (!okBm && !okDepth) {
          showToast('文件内容无效', true);
          return;
        }
        renderAll(false);
        warmFaviconCache();
        state.bookmarksSinceLastSave = 0;
        BookVaultBackup?.flush({ downloadFallback: false });
        showToast('导入成功');
        closeSettings();
        return;
      }

      if (parsed.type === 'bookvault-depth' || (parsed.days && !parsed.id)) {
        if (!importDepthPayload(parsed)) {
          showToast('深度数据无效', true);
          return;
        }
        if (state.currentView === 'depth') renderAll(false);
        showToast('深度数据导入成功');
        closeSettings();
        return;
      }

      if (!importBookmarksTree(parsed)) {
        showToast('文件格式不正确', true);
        return;
      }
      renderAll(false);
      warmFaviconCache();
      state.bookmarksSinceLastSave = 0;
      showToast('导入成功');
      closeSettings();
    } catch {
      showToast('解析失败，请检查文件', true);
    } finally {
      e.target.value = '';
    }
  };
  reader.readAsText(file);
});

let _toastTimer;
function showToast(msg, isError = false) {
  const el = $('toast');
  el.textContent = msg;
  el.style.background = isError ? 'var(--danger)' : '';
  el.style.color = isError ? '#fff' : '';
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

/* ══════════════════════════════════════════
   RENDER
══════════════════════════════════════════ */
function navigateTo(view, folderId = state.currentFolderId) {
  if (state.transitioning) return;
  const same = state.currentView === view && state.currentFolderId === folderId && !state.searchQuery;
  if (same && view !== 'stats') return;

  state.transitioning = true;
  contentArea.classList.remove('is-entering');
  contentArea.classList.add('is-leaving');

  setTimeout(() => {
    state.currentView = view;
    state.currentFolderId = folderId;
    if (view === 'folder') state.expandedIds.add(folderId);
    state.searchQuery = '';
    if (searchInput) searchInput.value = '';
    renderTree();
    renderBreadcrumb();
    renderContent();
    contentArea.classList.remove('is-leaving');
    contentArea.classList.add('is-entering');
    saveData();
    state.transitioning = false;
  }, 180);
}

function renderTree() {
  folderTree.innerHTML = '';

  const rootRow = document.createElement('div');
  rootRow.className = 'tree-root' + (state.currentView === 'folder' && state.currentFolderId === 'root' ? ' active' : '');
  rootRow.title = '全部收藏';
  rootRow.innerHTML = `<svg class="tree-icon" width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><polyline points="9 22 9 12 15 12 15 22" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="nav-label">全部收藏</span>`;
  rootRow.addEventListener('click', () => navigateTo('folder', 'root'));
  setupTreeRowDrop(rootRow, state.root);
  folderTree.appendChild(rootRow);

  const favRow = document.createElement('div');
  favRow.className = 'tree-root tree-root-fav' + (state.currentView === 'favorites' ? ' active' : '');
  favRow.title = '我的收藏';
  favRow.innerHTML = `<svg class="tree-icon" width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${state.currentView === 'favorites' ? 'fill="currentColor"' : ''}/></svg><span class="nav-label">我的收藏</span>`;
  favRow.addEventListener('click', () => navigateTo('favorites'));
  folderTree.appendChild(favRow);

  const depthRow = document.createElement('div');
  depthRow.className = 'tree-root' + (state.currentView === 'depth' ? ' active' : '');
  depthRow.title = '使用深度';
  depthRow.innerHTML = `<svg class="tree-icon" width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="nav-label">使用深度</span>`;
  depthRow.addEventListener('click', () => navigateTo('depth'));
  folderTree.appendChild(depthRow);

  const statsRow = document.createElement('div');
  statsRow.className = 'tree-root tree-root-stats' + (state.currentView === 'stats' ? ' active' : '');
  statsRow.title = '访问统计';
  statsRow.innerHTML = `<svg class="tree-icon" width="14" height="14" viewBox="0 0 24 24" fill="none"><line x1="18" y1="20" x2="18" y2="10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="12" y1="20" x2="12" y2="4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="6" y1="20" x2="6" y2="14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span class="nav-label">访问统计</span>`;
  statsRow.addEventListener('click', () => navigateTo('stats'));
  folderTree.appendChild(statsRow);

  const sep = document.createElement('div');
  sep.className = 'tree-separator';
  folderTree.appendChild(sep);

  function renderNode(node, depth) {
    if (node.type !== 'folder' || node.id === 'root') return;
    const isActive = state.currentView === 'folder' && state.currentFolderId === node.id;
    const isExpanded = state.expandedIds.has(node.id);
    const hasChildren = (node.children || []).some(c => c.type === 'folder');

    const rowEl = document.createElement('div');
    rowEl.className = 'tree-row' + (isActive ? ' active' : '');
    rowEl.dataset.id = node.id;
    rowEl.title = node.name;
    rowEl.style.paddingLeft = (12 + depth * 14) + 'px';

    const chevron = `<svg class="tree-chevron ${isExpanded ? 'expanded' : ''}" width="12" height="12" viewBox="0 0 24 24" fill="none" style="visibility:${hasChildren ? 'visible' : 'hidden'}"><polyline points="9 18 15 12 9 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const folderIcon = `<svg class="tree-icon" width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    rowEl.innerHTML = `${chevron}${folderIcon}<span class="tree-label nav-label">${escHtml(node.name)}</span>`;

    rowEl.addEventListener('click', e => {
      e.stopPropagation();
      if (e.target.closest('.tree-chevron')) {
        isExpanded ? state.expandedIds.delete(node.id) : state.expandedIds.add(node.id);
        renderTree();
        return;
      }
      navigateTo('folder', node.id);
    });
    rowEl.addEventListener('contextmenu', e => { e.preventDefault(); openContextMenu(e, node); });
    setupTreeRowDrop(rowEl, node);
    folderTree.appendChild(rowEl);

    if (isExpanded) (node.children || []).forEach(c => renderNode(c, depth + 1));
  }
  (state.root.children || []).forEach(c => renderNode(c, 0));
}

function setupTreeRowDrop(rowEl, targetNode) {
  rowEl.addEventListener('dragover', e => {
    e.preventDefault();
    const dragId = state.drag.sourceId;
    if (!dragId || dragId === targetNode.id || isDescendant(dragId, targetNode.id)) return;
    e.dataTransfer.dropEffect = 'move';
    clearAllDragStyles();
    const rect = rowEl.getBoundingClientRect();
    const relY = e.clientY - rect.top;
    const zone = rect.height * 0.28;
    if (targetNode.type === 'folder' && relY > zone && relY < rect.height - zone) {
      rowEl.classList.add('drag-over-folder');
      state.drag.pendingTargetId = targetNode.id;
      state.drag.pendingPosition = 'into';
    } else if (relY < rect.height / 2) {
      rowEl.classList.add('drag-over-top');
      state.drag.pendingTargetId = targetNode.id;
      state.drag.pendingPosition = 'before';
    } else {
      rowEl.classList.add('drag-over-bottom');
      state.drag.pendingTargetId = targetNode.id;
      state.drag.pendingPosition = 'after';
    }
  });
  rowEl.addEventListener('dragleave', e => {
    if (!rowEl.contains(e.relatedTarget)) clearAllDragStyles();
  });
}

function clearAllDragStyles() {
  document.querySelectorAll('.drag-over-top,.drag-over-bottom,.drag-over-folder,.drag-over')
    .forEach(el => el.classList.remove('drag-over-top', 'drag-over-bottom', 'drag-over-folder', 'drag-over'));
}

function renderBreadcrumb() {
  breadcrumb.innerHTML = '';
  if (state.currentView === 'favorites') {
    breadcrumb.innerHTML = '<span>我的收藏</span>';
    return;
  }
  if (state.currentView === 'depth') {
    breadcrumb.innerHTML = '<span>使用深度</span>';
    return;
  }
  if (state.currentView === 'stats') {
    breadcrumb.innerHTML = '<span>访问统计</span>';
    return;
  }
  getBreadcrumb(state.currentFolderId).forEach((node, i, arr) => {
    if (i > 0) {
      const s = document.createElement('span');
      s.className = 'breadcrumb-sep';
      s.textContent = '/';
      breadcrumb.appendChild(s);
    }
    const el = document.createElement('span');
    el.textContent = node.id === 'root' ? '全部收藏' : node.name;
    if (i < arr.length - 1) {
      el.addEventListener('click', () => navigateTo('folder', node.id));
    }
    breadcrumb.appendChild(el);
  });
}

function sortedWithFavFirst(items) {
  const folders = items.filter(i => i.type === 'folder');
  const favBms = items.filter(i => i.type === 'bookmark' && i.isFavorite);
  const restBms = items.filter(i => i.type === 'bookmark' && !i.isFavorite);
  return [...folders, ...favBms, ...restBms];
}

function renderModuleFrame(src, title) {
  contentArea.classList.add('is-module');
  const frame = document.createElement('iframe');
  frame.className = 'module-frame';
  frame.title = title;
  frame.src = src;
  frame.setAttribute('allow', 'accelerometer');
  contentArea.appendChild(frame);
}

function renderDepthView() {
  const appearance = state.settings.appearance === 'light' ? 'light' : 'dark';
  renderModuleFrame(`depth-embed.html?appearance=${appearance}`, '使用深度');
}

function renderContent() {
  contentArea.innerHTML = '';
  contentArea.classList.remove('is-module');
  emptyState.hidden = true;

  if (state.currentView === 'stats') { renderStatsView(); return; }
  if (state.currentView === 'favorites') { renderFavoritesView(); return; }
  if (state.currentView === 'depth') { renderDepthView(); return; }

  const { node: folder } = findNodeById(state.currentFolderId) || { node: state.root };
  const q = state.searchQuery.toLowerCase().trim();
  let items = folder.children || [];

  if (q) {
    items = [];
    function collectAll(node) {
      if (node.type === 'bookmark') {
        if (
          node.name.toLowerCase().includes(q) ||
          (node.description || '').toLowerCase().includes(q) ||
          node.url.toLowerCase().includes(q)
        ) items.push(node);
      }
      (node.children || []).forEach(collectAll);
    }
    collectAll(state.root);
  }

  const sorted = sortedWithFavFirst(items);

  if (!q && state.currentFolderId === 'root') {
    const favBms = getAllBookmarks().filter(b => b.isFavorite);
    if (favBms.length) renderFeaturedSection(favBms);
  }

  if (!sorted.length && !contentArea.children.length) {
    emptyState.hidden = false;
    return;
  }

  sorted.forEach(item => {
    const card = item.type === 'folder' ? createFolderCard(item) : createBookmarkCard(item);
    setupCardDrag(card, item);
    contentArea.appendChild(card);
  });

  setupContentAreaDrop(folder);
}

function renderFeaturedSection(favBms) {
  const section = document.createElement('div');
  section.className = 'featured-section';
  const header = document.createElement('div');
  header.className = 'featured-header';
  header.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" fill="currentColor" stroke="currentColor" stroke-width="1.5"/></svg><span>精选收藏</span>`;
  section.appendChild(header);

  const grid = document.createElement('div');
  grid.className = 'featured-grid';
  favBms.slice(0, 8).forEach(bm => grid.appendChild(createFeaturedCard(bm)));
  section.appendChild(grid);

  const divider = document.createElement('div');
  divider.className = 'section-divider';
  divider.innerHTML = '<span>全部内容</span>';
  section.appendChild(divider);

  const wrapper = document.createElement('div');
  wrapper.className = 'featured-wrapper';
  wrapper.appendChild(section);
  contentArea.appendChild(wrapper);
}

function createFeaturedCard(node) {
  const card = document.createElement('div');
  card.className = 'card-featured';
  card.dataset.id = node.id;
  const domain = getBookmarkDomain(node);
  const icon = bookmarkIconModel(node, 64);
  card.innerHTML = `
    <div class="card-featured-favicon">
      <img class="${icon.isFallback ? 'is-fallback-icon' : ''}" src="${icon.src}" data-fallback-src="${icon.fallbackSrc}" alt="" onerror="showIconFallback(this)">
      <div class="favicon-fallback card-featured-fallback" style="display:none">${escHtml(icon.initial)}</div>
    </div>
    <span class="card-featured-name">${escHtml(node.name)}</span>
    <span class="card-featured-domain">${escHtml(domain)}</span>`;
  card.addEventListener('click', () => {
    recordClick(node);
    window.open(node.url, '_blank', 'noopener,noreferrer');
  });
  card.addEventListener('contextmenu', e => { e.preventDefault(); openContextMenu(e, node); });
  return card;
}

function renderFavoritesView() {
  const favBms = getAllBookmarks().filter(b => b.isFavorite);
  if (!favBms.length) {
    emptyState.hidden = false;
    emptyState.querySelector('.empty-title').textContent = '还没有收藏';
    emptyState.querySelector('.empty-sub').textContent = '右键书签卡片，选择「添加收藏」';
    return;
  }
  emptyState.querySelector('.empty-title').textContent = '这里还没有内容';
  emptyState.querySelector('.empty-sub').textContent = '点击左侧按钮添加文件夹或书签';
  favBms.forEach(bm => contentArea.appendChild(createBookmarkCard(bm)));
}

function renderStatsView() {
  const all = getAllBookmarks();
  const now = Date.now();
  const wk = 7 * 864e5;
  const totalClicks = all.reduce((s, b) => s + (b.clickCount || 0), 0);
  const activeSites = all.filter(b => b.clickCount > 0).length;
  const weekClicks = all
    .filter(b => b.lastAccessed && now - b.lastAccessed <= wk)
    .reduce((s, b) => s + (b.clickCount || 0), 0);

  const wrapper = document.createElement('div');
  wrapper.className = 'stats-page-wrapper';
  wrapper.id = 'stats-content';
  wrapper.innerHTML = `
    <div class="stats-page-header">
      <div>
        <h2 class="stats-page-title">访问统计</h2>
        <p class="stats-page-sub">按点击次数排行你的常用网页</p>
      </div>
      <button class="data-btn data-btn-danger" id="btn-clear-stats-inline" type="button">清空统计</button>
    </div>
    <div class="stats-summary">
      <div class="stats-summary-card">
        <span class="stats-summary-val">${totalClicks}</span>
        <span class="stats-summary-label">总点击</span>
      </div>
      <div class="stats-summary-card">
        <span class="stats-summary-val">${activeSites}</span>
        <span class="stats-summary-label">活跃站点</span>
      </div>
      <div class="stats-summary-card">
        <span class="stats-summary-val">${weekClicks}</span>
        <span class="stats-summary-label">本周点击</span>
      </div>
    </div>
    <div class="stats-time-tabs">
      <button class="stats-time-btn" data-range="all" type="button">所有时间</button>
      <button class="stats-time-btn" data-range="month" type="button">本月</button>
      <button class="stats-time-btn" data-range="week" type="button">本周</button>
    </div>
    <div class="stats-list"></div>`;
  contentArea.appendChild(wrapper);
  const listEl = wrapper.querySelector('.stats-list');
  const tabBtns = Array.from(wrapper.querySelectorAll('.stats-time-btn'));
  buildStatsList(listEl, tabBtns, state.statsTab);
  tabBtns.forEach(b => b.addEventListener('click', () => {
    state.statsTab = b.dataset.range;
    buildStatsList(listEl, tabBtns, state.statsTab);
  }));
  wrapper.querySelector('#btn-clear-stats-inline').addEventListener('click', () => {
    getAllBookmarks().forEach(bm => { bm.clickCount = 0; bm.lastAccessed = null; });
    saveData();
    renderAll(false);
    showToast('访问统计已清空');
  });
}

function recordClick(node) {
  node.clickCount = (node.clickCount || 0) + 1;
  node.lastAccessed = Date.now();
  saveData();
}

function createFolderCard(node) {
  const card = document.createElement('div');
  card.className = 'card-folder';
  card.dataset.id = node.id;
  card.innerHTML = `
    <div class="card-folder-icon">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </div>
    <div class="card-folder-info">
      <div class="card-folder-name">${escHtml(node.name)}</div>
      <div class="card-folder-count">${countChildren(node)}</div>
    </div>
    <button class="card-menu-btn" type="button" title="更多操作">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="5" r="1.5" fill="currentColor"/>
        <circle cx="12" cy="12" r="1.5" fill="currentColor"/>
        <circle cx="12" cy="19" r="1.5" fill="currentColor"/>
      </svg>
    </button>`;
  card.addEventListener('click', e => {
    if (e.target.closest('.card-menu-btn')) return;
    navigateTo('folder', node.id);
  });
  card.addEventListener('contextmenu', e => { e.preventDefault(); openContextMenu(e, node); });
  card.querySelector('.card-menu-btn').addEventListener('click', e => {
    e.stopPropagation();
    openContextMenu(e, node);
  });
  return card;
}

function createBookmarkCard(node) {
  const card = document.createElement('div');
  card.className = 'card-bookmark' + (node.isFavorite ? ' is-favorite' : '');
  card.dataset.id = node.id;
  const domain = getBookmarkDomain(node);
  const icon = bookmarkIconModel(node, 32);
  card.innerHTML = `
    <div class="card-bookmark-header">
      <div class="favicon-wrap">
        <img class="${icon.isFallback ? 'is-fallback-icon' : ''}" src="${icon.src}" data-fallback-src="${icon.fallbackSrc}" alt="" onerror="showIconFallback(this)">
        <div class="favicon-fallback" style="display:none">${escHtml(icon.initial)}</div>
      </div>
      <span class="card-bookmark-name">${escHtml(node.name)}</span>
      <button class="card-menu-btn" type="button" title="更多操作">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="5" r="1.5" fill="currentColor"/>
          <circle cx="12" cy="12" r="1.5" fill="currentColor"/>
          <circle cx="12" cy="19" r="1.5" fill="currentColor"/>
        </svg>
      </button>
    </div>
    ${node.description ? `<div class="card-bookmark-desc">${escHtml(node.description)}</div>` : ''}
    <div class="card-bookmark-url">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="2"/>
        <line x1="2" y1="12" x2="22" y2="12" stroke="currentColor" stroke-width="2"/>
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" stroke="currentColor" stroke-width="2"/>
      </svg>
      ${escHtml(domain)}
    </div>`;
  card.addEventListener('click', e => {
    if (e.target.closest('.card-menu-btn')) return;
    recordClick(node);
    window.open(node.url, '_blank', 'noopener,noreferrer');
  });
  card.addEventListener('contextmenu', e => { e.preventDefault(); openContextMenu(e, node); });
  card.querySelector('.card-menu-btn').addEventListener('click', e => {
    e.stopPropagation();
    openContextMenu(e, node);
  });
  return card;
}

const undoStack = [];
function pushUndo() {
  undoStack.push(JSON.stringify(state.root));
  if (undoStack.length > 50) undoStack.shift();
}
function undo() {
  if (!undoStack.length) { showToast('没有可撤销的操作'); return; }
  state.root = JSON.parse(undoStack.pop());
  if (!findNodeById(state.currentFolderId)) state.currentFolderId = 'root';
  saveData();
  renderAll(false);
  showToast('已撤销');
}

function getCardIndex(el) {
  return Array.from(contentArea.querySelectorAll('.card-folder,.card-bookmark')).indexOf(el);
}

function setupCardDrag(card, node) {
  card.setAttribute('draggable', 'true');
  card.addEventListener('dragstart', e => {
    state.drag.sourceId = node.id;
    state.drag.sourceType = 'card';
    state.drag.pendingTargetId = null;
    state.drag.pendingPosition = null;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', node.id);
    setTimeout(() => card.classList.add('dragging'), 0);
  });
  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
    clearAllDragStyles();
    const { sourceId, pendingTargetId, pendingPosition } = state.drag;
    if (sourceId) {
      pushUndo();
      let moved = false;
      if (!pendingTargetId) {
        const folder = state.drag.currentFolder;
        const { node: dn, parentArr: pa } = findNodeById(sourceId) || {};
        if (dn && pa && folder) {
          const si = pa.indexOf(dn);
          if (si !== -1 && !(pa === folder.children && si === folder.children.length - 1)) {
            pa.splice(si, 1);
            if (!folder.children) folder.children = [];
            folder.children.push(dn);
            moved = true;
          }
        }
      } else if (pendingPosition) {
        moved = moveNode(sourceId, pendingTargetId, pendingPosition);
      }
      if (moved) {
        saveData();
        renderAll(false);
      } else {
        undoStack.pop();
      }
    }
    state.drag.sourceId = state.drag.pendingTargetId = state.drag.pendingPosition = null;
  });
  card.addEventListener('dragover', e => {
    e.preventDefault();
    const dragId = state.drag.sourceId;
    if (!dragId || dragId === node.id) return;
    e.dataTransfer.dropEffect = 'move';
    clearAllDragStyles();
    card.classList.add('drag-over');
    const sourceCard = contentArea.querySelector(`[data-id="${dragId}"]`);
    const srcIdx = sourceCard ? getCardIndex(sourceCard) : -1;
    const tgtIdx = getCardIndex(card);
    if (node.type === 'folder') {
      const rect = card.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      if (relX > rect.width * 0.2 && relX < rect.width * 0.8) {
        state.drag.pendingTargetId = node.id;
        state.drag.pendingPosition = 'into';
        return;
      }
    }
    state.drag.pendingTargetId = node.id;
    state.drag.pendingPosition = srcIdx <= tgtIdx ? 'after' : 'before';
  });
  card.addEventListener('dragleave', e => {
    if (!card.contains(e.relatedTarget)) card.classList.remove('drag-over');
  });
}

function setupContentAreaDrop(folder) {
  state.drag.currentFolder = folder;
}

function renderAll(animate = true) {
  renderTree();
  renderBreadcrumb();
  if (animate) {
    contentArea.classList.remove('is-leaving');
    contentArea.classList.add('is-entering');
  }
  renderContent();
  saveData();
}

/* ══════════════════════════════════════════
   CONTEXT / MODAL
══════════════════════════════════════════ */
function openContextMenu(e, node) {
  state.contextTarget = node;
  $('ctx-edit-label').textContent = node.type === 'bookmark' ? '编辑' : '重命名';

  const ctxFav = $('ctx-fav');
  const favDiv = $('ctx-fav-divider');
  if (ctxFav) {
    ctxFav.hidden = node.type !== 'bookmark';
    if (favDiv) favDiv.hidden = node.type !== 'bookmark';
    if (node.type === 'bookmark') {
      const label = ctxFav.querySelector('.ctx-fav-label');
      const path = ctxFav.querySelector('path');
      if (label) label.textContent = node.isFavorite ? '取消收藏' : '添加收藏';
      if (path) path.setAttribute('fill', node.isFavorite ? 'currentColor' : 'none');
      ctxFav.style.color = node.isFavorite ? 'var(--accent)' : '';
    }
  }

  contextMenu.hidden = false;
  contextMenu.style.left = Math.min(e.clientX, window.innerWidth - 190) + 'px';
  contextMenu.style.top = Math.min(e.clientY, window.innerHeight - 110) + 'px';
}

function closeContextMenu() {
  contextMenu.hidden = true;
  state.contextTarget = null;
}

$('ctx-edit').addEventListener('click', () => {
  const n = state.contextTarget;
  closeContextMenu();
  if (!n) return;
  n.type === 'bookmark' ? openEditBookmarkModal(n) : openRenameFolderModal(n);
});
$('ctx-delete').addEventListener('click', () => {
  const n = state.contextTarget;
  closeContextMenu();
  if (!n) return;
  confirmDelete(n);
});
$('ctx-fav').addEventListener('click', () => {
  const n = state.contextTarget;
  closeContextMenu();
  if (!n || n.type !== 'bookmark') return;
  n.isFavorite = !n.isFavorite;
  saveData();
  showToast(n.isFavorite ? '已添加收藏' : '已取消收藏');
  renderAll(false);
});

document.addEventListener('click', e => {
  if (!contextMenu.contains(e.target)) closeContextMenu();
  if (
    !settingsPanel.hidden &&
    !settingsPanel.contains(e.target) &&
    !$('btn-settings').contains(e.target)
  ) closeSettings();
});

let _modalCb = null;
function openModal(title, bodyHTML, onConfirm) {
  modalTitle.textContent = title;
  modalBody.innerHTML = bodyHTML;
  _modalCb = onConfirm;
  modalConfirm.textContent = '确认';
  modalConfirm.style.background = '';
  modalOverlay.hidden = false;
  setTimeout(() => {
    const f = modalBody.querySelector('input,textarea');
    if (f) { f.focus(); if (f.select) f.select(); }
  }, 40);
}

function closeModal(clearDraftFlag = false) {
  modalOverlay.hidden = true;
  _modalCb = null;
  if (clearDraftFlag) {
    state.bookmarkDraft = null;
    saveDraft(null);
  }
}

modalConfirm.addEventListener('click', () => { if (_modalCb) _modalCb(); });
modalCancel.addEventListener('click', () => closeModal(true));
modalClose.addEventListener('click', () => closeModal(true));
modalOverlay.addEventListener('mousedown', e => {
  if (e.target === modalOverlay) modalOverlay.dataset.isOverlayClick = 'true';
});
modalOverlay.addEventListener('mouseup', e => {
  if (e.target === modalOverlay && modalOverlay.dataset.isOverlayClick === 'true') {
    const nameEl = $('bm-name');
    const urlEl = $('bm-url');
    const descEl = $('bm-desc');
    if (nameEl || urlEl) {
      const d = { name: nameEl?.value || '', url: urlEl?.value || '', desc: descEl?.value || '' };
      if (d.name || d.url || d.desc) {
        state.bookmarkDraft = d;
        saveDraft(d);
      }
    }
    closeModal(false);
  }
  modalOverlay.dataset.isOverlayClick = 'false';
});
$('modal').addEventListener('mousedown', () => {
  modalOverlay.dataset.isOverlayClick = 'false';
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!modalOverlay.hidden) {
      const nameEl = $('bm-name');
      const urlEl = $('bm-url');
      const descEl = $('bm-desc');
      if (nameEl || urlEl) {
        const d = { name: nameEl?.value || '', url: urlEl?.value || '', desc: descEl?.value || '' };
        if (d.name || d.url || d.desc) {
          state.bookmarkDraft = d;
          saveDraft(d);
        }
      }
      closeModal(false);
    }
    closeContextMenu();
    closeSettings();
  }
  if (e.key === 'Enter' && !modalOverlay.hidden) {
    if (document.activeElement?.tagName === 'TEXTAREA') return;
    modalConfirm.click();
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && modalOverlay.hidden) {
    e.preventDefault();
    undo();
  }
});

$('btn-new-folder').addEventListener('click', () => {
  openModal(
    '新建文件夹',
    `<div class="form-group"><label class="form-label">文件夹名称</label><input class="form-input" id="input-folder-name" placeholder="例如：工作、设计、娱乐…"/></div>`,
    () => {
      const name = $('input-folder-name').value.trim();
      if (!name) { shakeEl($('input-folder-name')); return; }
      pushUndo();
      const { node: cur } = findNodeById(state.currentFolderId) || { node: state.root };
      if (!cur.children) cur.children = [];
      cur.children.push({ type: 'folder', id: uid(), name, children: [] });
      closeModal(false);
      renderAll(false);
    }
  );
});

$('btn-new-bookmark').addEventListener('click', openNewBookmarkModal);

function isUrl(str) {
  try {
    new URL(str);
    return true;
  } catch {
    return /^https?:\/\/\S+$/.test(str) || /^\S+\.\S+$/.test(str);
  }
}

async function queryClipboardPermission() {
  if (!navigator.permissions?.query) return 'unknown';
  try {
    const status = await navigator.permissions.query({ name: 'clipboard-read' });
    return status.state; // granted | denied | prompt
  } catch {
    return 'unknown';
  }
}

async function canReadClipboardQuietly() {
  if (!state.settings.clipboardAutoFill || !navigator.clipboard?.readText) return false;
  const perm = await queryClipboardPermission();
  // Only auto-read when already granted; 'unknown' still tries because user enabled it once in settings
  return perm === 'granted' || perm === 'unknown';
}

async function requestClipboardAccess() {
  if (!navigator.clipboard?.readText) {
    showToast('当前环境不支持剪贴板读取', true);
    return false;
  }
  try {
    await navigator.clipboard.readText();
    return true;
  } catch {
    showToast('未获得剪贴板权限', true);
    return false;
  }
}

async function applyClipboardAutoFill(enabled) {
  if (!enabled) {
    state.settings.clipboardAutoFill = false;
    saveSettings();
    setClaySwitch('switch-clipboard', false);
    return;
  }
  const ok = await requestClipboardAccess();
  state.settings.clipboardAutoFill = ok;
  saveSettings();
  setClaySwitch('switch-clipboard', ok);
  if (ok) showToast('已开启剪贴板自动填入');
}

async function getClipboardUrl() {
  try {
    if (!(await canReadClipboardQuietly())) return null;
    const text = await navigator.clipboard.readText();
    if (text && isUrl(text.trim())) {
      let url = text.trim();
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
      return url;
    }
  } catch { /* silent — no permission prompt loop */ }
  return null;
}

function applySidebarCollapsed(collapsed) {
  const sidebar = $('sidebar');
  const btn = $('btn-sidebar-toggle');
  const on = !!collapsed;
  state.settings.sidebarCollapsed = on;
  saveSettings();
  sidebar?.classList.toggle('is-collapsed', on);
  if (btn) {
    btn.setAttribute('aria-expanded', on ? 'false' : 'true');
    btn.title = on ? '展开侧边栏' : '收起侧边栏';
    btn.setAttribute('aria-label', btn.title);
  }
}

async function openNewBookmarkModal() {
  const d = state.bookmarkDraft || {};
  let initialUrl = d.url || '';
  if (!initialUrl) {
    const clipboardUrl = await getClipboardUrl();
    if (clipboardUrl) initialUrl = clipboardUrl;
  }

  openModal(
    '新建书签',
    `<div class="form-group"><label class="form-label">网站名称 <span style="color:var(--danger)">*</span></label>
       <input class="form-input" id="bm-name" placeholder="例如：GitHub" value="${escHtml(d.name || '')}"/></div>
     <div class="form-group"><label class="form-label">URL <span style="color:var(--danger)">*</span></label>
       <input class="form-input" id="bm-url" placeholder="https://example.com" type="url" value="${escHtml(initialUrl)}"/></div>
     <div class="form-group"><label class="form-label">描述（可选）</label>
       <textarea class="form-input" id="bm-desc" placeholder="简单描述这个网站…">${escHtml(d.desc || '')}</textarea></div>`,
    () => {
      const name = $('bm-name').value.trim();
      let url = $('bm-url').value.trim();
      const desc = $('bm-desc').value.trim();
      if (!name) { shakeEl($('bm-name')); return; }
      if (!url) { shakeEl($('bm-url')); return; }
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
      pushUndo();
      const { node: cur } = findNodeById(state.currentFolderId) || { node: state.root };
      if (!cur.children) cur.children = [];
      const newNode = {
        type: 'bookmark',
        id: uid(),
        name: normalizeBookmarkName(name),
        url,
        description: desc,
        createdAt: Date.now(),
        isFavorite: false,
        clickCount: 0,
        lastAccessed: null,
        favicon: null,
      };
      cur.children.push(newNode);
      closeModal(true);
      renderAll(false);
      fetchAndCacheFavicon(newNode);
      state.bookmarksSinceLastSave++;
      if (state.bookmarksSinceLastSave % 5 === 0) promptAutoSave();
    }
  );
}

function openEditBookmarkModal(node) {
  const prevUrl = node.url;
  openModal(
    '编辑书签',
    `<div class="form-group"><label class="form-label">网站名称 <span style="color:var(--danger)">*</span></label>
       <input class="form-input" id="edit-bm-name" value="${escHtml(node.name)}"/></div>
     <div class="form-group"><label class="form-label">URL <span style="color:var(--danger)">*</span></label>
       <input class="form-input" id="edit-bm-url" type="url" value="${escHtml(node.url)}"/></div>
     <div class="form-group"><label class="form-label">描述</label>
       <textarea class="form-input" id="edit-bm-desc">${escHtml(node.description || '')}</textarea></div>`,
    () => {
      const name = $('edit-bm-name').value.trim();
      let url = $('edit-bm-url').value.trim();
      const desc = $('edit-bm-desc').value.trim();
      if (!name) { shakeEl($('edit-bm-name')); return; }
      if (!url) { shakeEl($('edit-bm-url')); return; }
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
      pushUndo();
      node.name = normalizeBookmarkName(name);
      node.url = url;
      node.description = desc;
      if (url !== prevUrl) {
        node.favicon = null;
        fetchAndCacheFavicon(node);
      }
      closeModal(false);
      renderAll(false);
    }
  );
}

function openRenameFolderModal(node) {
  openModal(
    '重命名文件夹',
    `<div class="form-group"><label class="form-label">文件夹名称</label><input class="form-input" id="input-rename" value="${escHtml(node.name)}"/></div>`,
    () => {
      const name = $('input-rename').value.trim();
      if (!name) { shakeEl($('input-rename')); return; }
      pushUndo();
      node.name = name;
      closeModal(false);
      renderAll(false);
    }
  );
}

function confirmDelete(node) {
  const label = node.type === 'folder'
    ? `文件夹「${node.name}」及其所有内容`
    : `书签「${node.name}」`;
  openModal(
    '确认删除',
    `<p style="font-size:13.5px;color:var(--text-secondary);line-height:1.6">确定要删除 <strong style="color:var(--text-primary)">${escHtml(label)}</strong> 吗？<br>此操作可按 Ctrl+Z 撤销。</p>`,
    () => {
      if (node.id === state.currentFolderId) state.currentFolderId = 'root';
      pushUndo();
      deleteNodeById(node.id);
      closeModal(false);
      renderAll(false);
    }
  );
  modalConfirm.textContent = '删除';
  modalConfirm.style.background = 'var(--danger)';
}

searchInput.addEventListener('input', () => {
  state.searchQuery = searchInput.value;
  if (state.searchQuery) {
    state.currentView = 'folder';
    renderContent();
    breadcrumb.innerHTML = `<span style="cursor:pointer" id="bc-home">全部收藏</span><span class="breadcrumb-sep">/</span><span>「${escHtml(state.searchQuery)}」的搜索结果</span>`;
    $('bc-home').addEventListener('click', () => {
      searchInput.value = '';
      state.searchQuery = '';
      navigateTo('folder', 'root');
    });
  } else {
    renderAll(false);
  }
});

function shakeEl(el) {
  if (!el) return;
  el.style.animation = 'none';
  void el.offsetHeight;
  el.style.animation = 'shake 320ms ease';
  el.addEventListener('animationend', () => { el.style.animation = ''; }, { once: true });
}

function promptAutoSave() {
  openModal(
    '保存备份',
    `<p style="font-size:13.5px;color:var(--text-secondary);line-height:1.7">
      你已新增了 <strong style="color:var(--text-primary)">${state.bookmarksSinceLastSave} 个书签</strong>，
      建议备份到文件夹，防止浏览器清理本地存储时丢失数据。
    </p>`,
    () => { doExport(); }
  );
  modalConfirm.textContent = '备份到文件夹';
}

contentArea.addEventListener('dragover', e => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
});

/* ══════════════════════════════════════════
   BOOT
══════════════════════════════════════════ */
function snowAllowed() {
  return !!state.settings.snowEnabled && state.settings.appearance !== 'light';
}

function syncSnowForAppearance() {
  const snowCanvas = $('snow-canvas');
  const allow = snowAllowed();
  if (!allow) {
    state.snow?.setEnabled(false);
    snowCanvas?.classList.add('is-off');
    return;
  }
  if (state.splashDone) startSnowBackground();
}

function startSnowBackground() {
  const snowCanvas = $('snow-canvas');
  if (!snowCanvas || !window.BookVaultSnow) return;
  const allow = snowAllowed();
  if (!state.snow) {
    state.snow = BookVaultSnow.createSnow(snowCanvas, { enabled: allow });
  }
  state.snow.setEnabled(allow);
  if (!allow) {
    snowCanvas.classList.add('is-off');
    snowCanvas.classList.remove('is-pending');
    return;
  }
  state.snow.start();
  snowCanvas.classList.remove('is-pending', 'is-off');
  snowCanvas.style.opacity = '';
  snowCanvas.style.visibility = '';
}

function bootExtras() {
  if (window.BookVaultDepth && !state.depth) {
    state.depth = BookVaultDepth.createDepth({
      onChange: () => {},
      onExport: () => { BookVaultBackup?.backupNow?.(); },
    });
    state.depth.start();
  }

  if (window.BookVaultBackup) {
    BookVaultBackup.register(() => buildBundle());
    BookVaultBackup.onStatus?.(updateBackupFolderStatus);
    BookVaultBackup.armAutoFlush();
  }
}

async function boot() {
  if (state.currentView === 'calendar') state.currentView = 'folder';
  applyTheme(state.settings.theme);
  applyAppearance(state.settings.appearance);
  applySidebarCollapsed(state.settings.sidebarCollapsed);
  resetLegacyFaviconCache();

  // Register backup before any saveData/schedule runs
  bootExtras();
  await BookVaultBackup?.restoreHandle?.();
  updateBackupFolderStatus();

  // Restore disk backup into empty localStorage before first paint of content
  await restoreFromBackupIfNeeded();

  renderAll(false);
  warmFaviconCache();

  // Always show splash on open
  const splash = $('splash');
  splash.hidden = false;
  splash.classList.remove('is-exiting', 'is-gone');
  state.splashDone = false;

  Splash.start();
  splash?.addEventListener('click', () => Splash.enter());
  document.addEventListener('keydown', e => {
    if (!state.splashDone && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      Splash.enter();
    }
  });

  // showSplash only controls auto-enter timing — splash always shows first
  const autoEnterMs = state.settings.showSplash ? 8000 : 2200;
  setTimeout(() => {
    if (!state.splashDone) Splash.enter();
  }, autoEnterMs);
}

boot();
