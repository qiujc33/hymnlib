// ---- State ----
let allSongs   = [];
let activeFilters = {};
let searchQuery   = '';
// 'grid' | 'list' — restored from the user's last visit (falls back to grid).
let viewMode = (() => {
  try { return localStorage.getItem('viewMode') === 'list' ? 'list' : 'grid'; }
  catch (e) { return 'grid'; }
})();
let currentPage   = 1;
const PAGE_SIZE   = { grid: 21, list: 20 };
let setlist       = [];     // session-only, resets on close
let dragSrcIndex  = null;
let currentSong   = null;   // song shown in the open modal, for the setlist toggle
let pdfRenderToken = 0;     // guards against stale renders when songs are switched quickly
let libraryMode   = 'all';  // 'all' | 'favorites' | 'recent'
let favoriteTitles = new Set(readStoredArray('hymnlib:favorites'));
let recentTitles    = readStoredArray('hymnlib:recent');
let pdfJsPromise  = null;
let pdfLibPromise = null;

function readStoredArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.filter(v => typeof v === 'string') : [];
  } catch (e) { return []; }
}

function saveStoredArray(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
}

// PDF tools are self-hosted and loaded only when their feature is first used.
async function loadPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = import('./vendor/pdfjs/pdf.mjs').then(lib => {
      lib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.mjs', document.baseURI).href;
      return lib;
    });
  }
  return pdfJsPromise;
}

async function loadPdfLib() {
  if (!pdfLibPromise) pdfLibPromise = import('./vendor/pdf-lib/pdf-lib.esm.min.js');
  return pdfLibPromise;
}

// ---- Language ----
// 'zh' | 'en'. Sheet data stays Chinese; EN only changes UI strings, headings and
// how tags display (via CONFIG.TAGS_EN / CONFIG.CATEGORY_EN). Titles stay Chinese.
let lang = (() => {
  try { return localStorage.getItem('lang') === 'en' ? 'en' : 'zh'; } catch (e) { return 'zh'; }
})();

const STRINGS = {
  zh: {
    siteTitle: '敬拜诗歌库', siteSubtitle: '诗歌乐谱资源',
    filters: '筛选', toggleFilters: '展开或收起筛选', tagReference: '标签参考',
    tagReferenceDesc: '统一选歌标签的定义与使用范围', closeTagReference: '关闭标签参考',
    clearFilters: '清除筛选', searchPlaceholder: '搜索诗歌名称（支持拼音，如 yesu / ys）…',
    quickView: '快速查看', all: '全部', favorites: '收藏', recent: '最近查看',
    setlist: '选曲', gridView: '卡片视图', listView: '列表视图', pagination: '分页',
    loading: '正在加载诗歌库…', loadError: '加载失败，请检查网络连接或联系管理员。',
    noResults: '没有找到符合条件的诗歌', resultsCount: n => `共 ${n} 首`, songCount: n => `${n}首`,
    colTitle: '标题', colTitleEn: '英文标题', colTags: '标签',
    favorite: '收藏', unfavorite: '取消收藏', favorited: '已收藏',
    addToSetlist: '加入选曲', removeFromSetlist: '从选曲移除',
    zoomOut: '缩小', zoomIn: '放大', fitToggle: '整页 / 适合宽度', fitWidth: '适合宽度', fitPage: '整页',
    close: '关闭', scorePreview: '乐谱预览', noPdf: '此诗歌暂无乐谱文件。', downloadScore: '下载乐谱',
    pdfLoading: '乐谱加载中…', pdfError: '乐谱加载失败，请尝试下载。',
    setlistTitle: '诗歌顺序', clear: '清空', setlistEmpty: '尚未选择诗歌', downloadMerged: '下载合并PDF',
    merging: '合并中…', dragToReorder: '拖动排序', remove: '移除',
    details: '详情', openInTab: '在新标签页打开',
    setlistFile: (date, n) => `诗歌-${date}-${n}首.pdf`,
    langSwitch: 'Switch to English',
  },
  en: {
    siteTitle: 'Worship Hymn Library', siteSubtitle: 'Sheet music and audio for worship',
    filters: 'Filters', toggleFilters: 'Show or hide filters', tagReference: 'Tag Reference',
    tagReferenceDesc: 'Definitions and scope of the song-selection tags', closeTagReference: 'Close tag reference',
    clearFilters: 'Clear filters', searchPlaceholder: 'Search titles (pinyin works too, e.g. yesu / ys)…',
    quickView: 'Quick view', all: 'All', favorites: 'Favorites', recent: 'Recent',
    setlist: 'Setlist', gridView: 'Card view', listView: 'List view', pagination: 'Pagination',
    loading: 'Loading the library…', loadError: 'Failed to load. Check your connection or contact the administrator.',
    noResults: 'No songs match these filters', resultsCount: n => `${n} song${n === 1 ? '' : 's'}`, songCount: n => `${n}`,
    colTitle: 'Title', colTitleEn: 'English title', colTags: 'Tags',
    favorite: 'Favorite', unfavorite: 'Unfavorite', favorited: 'Favorited',
    addToSetlist: 'Add to setlist', removeFromSetlist: 'Remove from setlist',
    zoomOut: 'Zoom out', zoomIn: 'Zoom in', fitToggle: 'Whole page / fit width', fitWidth: 'Fit width', fitPage: 'Whole page',
    close: 'Close', scorePreview: 'Score preview', noPdf: 'No score file for this song yet.', downloadScore: 'Download score',
    pdfLoading: 'Loading score…', pdfError: 'Could not load the score. Try downloading it.',
    setlistTitle: 'Setlist', clear: 'Clear', setlistEmpty: 'No songs selected yet', downloadMerged: 'Download merged PDF',
    merging: 'Merging…', dragToReorder: 'Drag to reorder', remove: 'Remove',
    details: 'Details', openInTab: 'Open in new tab',
    setlistFile: (date, n) => `hymns-${date}-${n}.pdf`,
    langSwitch: '切换为中文',
  },
};

function t(key, ...args) {
  const v = (STRINGS[lang] && STRINGS[lang][key]) ?? STRINGS.zh[key] ?? key;
  return typeof v === 'function' ? v(...args) : v;
}

// Display name of a sheet tag (Chinese canonical value) in the current language.
function tagLabel(tag) {
  if (lang === 'en') { const en = CONFIG.TAGS_EN?.[tag]; if (en) return en[0]; }
  return tag;
}
function tagMeaning(tag, zhMeaning) {
  if (lang === 'en') { const en = CONFIG.TAGS_EN?.[tag]; if (en && en[1]) return en[1]; }
  return zhMeaning;
}
function categoryLabel(zh) {
  return lang === 'en' ? (CONFIG.CATEGORY_EN?.[zh] || zh) : zh;
}

// Apply static strings marked with data-i18n* attributes in index.html.
function applyStaticStrings() {
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  document.documentElement.dataset.lang = lang;
  document.title = t('siteTitle');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  document.querySelectorAll('[data-i18n-title]').forEach(el => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  const langBtn = document.getElementById('lang-toggle');
  if (langBtn) {
    langBtn.setAttribute('aria-checked', lang === 'en' ? 'true' : 'false');
    langBtn.setAttribute('aria-label', t('langSwitch'));
    langBtn.title = t('langSwitch');
  }
}

function setupLanguage() {
  applyStaticStrings();
  document.getElementById('lang-toggle').addEventListener('click', () => {
    lang = lang === 'en' ? 'zh' : 'en';
    try { localStorage.setItem('lang', lang); } catch (e) {}
    applyLanguage();
  });
}

// Re-render everything that carries translated text. Filters keep their active state
// because activeFilters stores the canonical Chinese values, not the display labels.
function applyLanguage() {
  applyStaticStrings();
  if (!allSongs.length) return;
  renderFilters();
  renderTagReference();
  updateLibraryModeButtons();
  updateSetlistBtn();
  updateClearButton();
  renderSongs();
  renderSetlistPanel();
  if (currentSong) {
    document.getElementById('modal-tags').innerHTML = tagPills(currentSong);
    updateModalSetlistBtn();
    updateModalFavoriteBtn();
    updateZoomLabel();
  }
}

// ---- Init ----
async function init() {
  setupTheme();
  setupLanguage();
  // Before the fetch: on phones the drawer must start collapsed, or it covers the
  // page until the song list arrives and then visibly slides away.
  setupFilterDrawer();
  if (!CONFIG.SHEET_CSV_URL) { showState('setup'); return; }
  try {
    allSongs = await fetchSongs();
    reconcileStoredSongs();
    validateTags(allSongs);
    showState('loaded');
    renderFilters();
    document.getElementById('clear-filters-btn').addEventListener('click', clearFilters);
    setupLibraryModes();
    renderSongs();
    updateSetlistBtn();
    setupSearch();
    loadPinyin();
    setupModal();
    setupTagReference();
    setupViewToggle();
    handleDirectLink();
  } catch (e) {
    console.error('Failed to load songs:', e);
    showState('error');
  }
}

// ---- Theme ----
// The inline head script already set data-theme (saved choice or OS preference);
// here we sync the button icon and let the user toggle + persist it.
function setupTheme() {
  const btn = document.getElementById('theme-toggle');
  const apply = theme => {
    document.documentElement.dataset.theme = theme;
    btn.setAttribute('aria-checked', theme === 'dark' ? 'true' : 'false');
  };
  let theme = document.documentElement.dataset.theme || 'light';
  apply(theme);
  btn.addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', theme); } catch (e) {}
    apply(theme);
  });
}

function showState(state) {
  document.getElementById('loading-state').style.display = state === 'loading' ? 'block' : 'none';
  document.getElementById('error-state').style.display   = state === 'error'   ? 'block' : 'none';
  document.getElementById('setup-state').style.display   = state === 'setup'   ? 'block' : 'none';
  document.getElementById('song-grid').style.display     = state === 'loaded' && viewMode === 'grid' ? 'grid' : 'none';
  document.getElementById('song-list').style.display     = state === 'loaded' && viewMode === 'list' ? 'block' : 'none';
}

// ---- Fetch & parse ----
async function fetchSongs() {
  const res = await fetch(CONFIG.SHEET_CSV_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseCSV(await res.text());
}

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = parseCSVLine(lines[0]).map(h => h.trim());
  return lines.slice(1).map(line => {
    const values = parseCSVLine(line);
    const obj = {};
    headers.forEach((h, i) => { obj[h] = (values[i] || '').trim(); });
    // Split on both ASCII ';' and full-width '；' — the sheet mixes them.
    const split = val => val ? val.split(/[;；]/).map(t => t.trim()).filter(Boolean) : [];
    const file = obj['PDF链接'] || '';
    const audioFile = obj['音频链接'] || '';
    return {
      title:     obj['标题']    || '',
      titleEn:   obj['英文标题'] || '',
      key:       obj['调']      || '',
      types:     split(obj['类型']),
      themes:    split(obj['主题']),
      segments:  split(obj['聚会环节']),
      // Accept the previous heading during a short publish/cache transition.
      observances: split(obj['节期场合'] || obj['节期礼仪']),
      notes:     obj['备注']    || '',
      file,
      downloadUrl: file ? `scores/${file}` : '',
      audioFile,
      // Accept either a full URL (external host) or a bare filename (served from audio/).
      audioUrl: audioFile ? (/^https?:\/\//i.test(audioFile) ? audioFile : `audio/${audioFile}`) : '',
    };
  }).filter(s => s.title);
}

function parseCSVLine(line) {
  const result = [];
  let field = '', inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQuotes && line[i + 1] === '"') { field += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (c === ',' && !inQuotes) {
      result.push(field); field = '';
    } else { field += c; }
  }
  result.push(field);
  return result;
}

// ---- Filters ----
function valuesFor(song, cat) {
  switch (cat) {
    case 'type':     return song.types;
    case 'theme':    return song.themes;
    case 'segment':  return song.segments;
    case 'observance': return song.observances;
    case 'key':      return song.key ? [song.key] : [];
    default:         return [];
  }
}

// Map of tag → number of songs carrying it, for one category.
function getTagCounts(cat) {
  const counts = new Map();
  allSongs.forEach(s => valuesFor(s, cat).forEach(v => counts.set(v, (counts.get(v) || 0) + 1)));
  return counts;
}

// Categories with a controlled vocabulary in CONFIG.TAGS, mapped to song fields.
const CANON_CATS = [
  { cat: 'type',     label: '类型', field: 'types' },
  { cat: 'theme',    label: '主题', field: 'themes' },
  { cat: 'segment',  label: '聚会环节', field: 'segments' },
  { cat: 'observance', label: '节期场合', field: 'observances' },
];

// Fix 1: warn (in console) about sheet tags that aren't in the canonical list,
// so typos and drift (e.g. 降临节 vs 降临期) surface instead of silently
// becoming their own filter button.
function validateTags(songs) {
  if (!CONFIG.TAGS) return;
  CANON_CATS.forEach(({ label, field }) => {
    const canon = new Set(Object.keys(CONFIG.TAGS[label] || {}));
    const unknown = new Map();
    songs.forEach(s => s[field].forEach(v => {
      if (!canon.has(v)) unknown.set(v, (unknown.get(v) || 0) + 1);
    }));
    if (unknown.size) {
      const list = [...unknown.entries()].map(([t, n]) => `${t}（${n}首）`).join('、');
      console.warn(`[标签校验] 「${label}」中有未登记的标签：${list}`);
    }
  });
}

function renderFilters() {
  const container = document.getElementById('filters-section');
  container.innerHTML = '';
  [{ id: 'type', label: '类型' }, { id: 'theme', label: '主题' },
   { id: 'segment', label: '聚会环节' }, { id: 'observance', label: '节期场合' },
   { id: 'key', label: '调' }]
  .forEach(({ id, label }) => {
    const counts = getTagCounts(id);
    const display = id === 'key' ? (v => v) : tagLabel;
    const tags = [...counts.keys()].sort((a, b) => display(a).localeCompare(display(b), lang === 'en' ? 'en' : 'zh'));
    if (!tags.length) return;
    activeFilters[id] = activeFilters[id] || new Set();
    const group = document.createElement('div');
    group.className = 'filter-group';
    const lbl = document.createElement('span');
    lbl.className = 'filter-label';
    lbl.textContent = categoryLabel(label);
    const tagsDiv = document.createElement('div');
    tagsDiv.className = 'filter-tags';
    tags.forEach(tag => {
      const btn = document.createElement('button');
      btn.className = 'tag-btn' + (activeFilters[id].has(tag) ? ' active' : '');
      btn.dataset.filterCat = id;
      btn.dataset.filterTag = tag;
      btn.innerHTML = `${esc(display(tag))} <span class="tag-count">${counts.get(tag)}</span>`;
      btn.addEventListener('click', () => toggleFilter(id, tag, btn));
      tagsDiv.appendChild(btn);
    });
    group.appendChild(lbl);
    group.appendChild(tagsDiv);
    container.appendChild(group);
  });
}

function toggleFilter(cat, tag, btn) {
  activeFilters[cat].has(tag) ? (activeFilters[cat].delete(tag), btn.classList.remove('active'))
                              : (activeFilters[cat].add(tag),    btn.classList.add('active'));
  updateClearButton();
  currentPage = 1;
  renderSongs();
}

function clearFilters() {
  Object.keys(activeFilters).forEach(c => activeFilters[c].clear());
  document.querySelectorAll('.tag-btn.active').forEach(b => b.classList.remove('active'));
  searchQuery = '';
  document.getElementById('search-input').value = '';
  updateClearButton();
  currentPage = 1;
  renderSongs();
}

function updateClearButton() {
  const activeCount = Object.values(activeFilters).reduce((n, s) => n + s.size, 0);
  const has = activeCount > 0 || searchQuery;
  document.getElementById('clear-filters-btn').disabled = !has;
  // Badge on the sidebar handle shows how many filters are active, even collapsed.
  const badge = document.getElementById('filter-active-count');
  badge.textContent = activeCount || '';
  badge.style.display = activeCount > 0 ? 'flex' : 'none';
}

// ---- Filter sidebar ----
// Open by default on wide screens; collapsed by default on narrow screens, where
// it acts as an overlay drawer. The circular handle toggles it in both cases.
const filterIsMobile = () => window.matchMedia('(max-width: 1024px)').matches;

function setupFilterDrawer() {
  const drawer = document.getElementById('filter-drawer');
  // Sensible default per screen size: open on desktop, collapsed (slide-in) on mobile.
  const applyDefault = () => drawer.classList.toggle('collapsed', filterIsMobile());
  applyDefault();
  window.matchMedia('(max-width: 1024px)').addEventListener('change', applyDefault);
  document.getElementById('filter-toggle').addEventListener('click', () => drawer.classList.toggle('collapsed'));
  document.getElementById('filter-overlay').addEventListener('click', closeFilterDrawer);
}

// Only auto-collapses in mobile/overlay mode, so the desktop sidebar never closes
// unexpectedly on overlay-click or Escape.
function closeFilterDrawer() {
  if (filterIsMobile()) document.getElementById('filter-drawer').classList.add('collapsed');
}

function songMatches(song) {
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    const hit = song.title.toLowerCase().includes(q)
             || song.titleEn.toLowerCase().includes(q)
             || (song.pinyin        && song.pinyin.includes(q))          // full pinyin, e.g. "yesu"
             || (song.pinyinInitials && song.pinyinInitials.includes(q)); // initials, e.g. "ys"
    if (!hit) return false;
  }
  if (activeFilters.type     ?.size > 0 && !song.types.some(t => activeFilters.type.has(t)))           return false;
  if (activeFilters.theme    ?.size > 0 && !song.themes.some(t => activeFilters.theme.has(t)))        return false;
  if (activeFilters.segment  ?.size > 0 && !song.segments.some(t => activeFilters.segment.has(t)))    return false;
  if (activeFilters.observance?.size > 0 && !song.observances.some(t => activeFilters.observance.has(t))) return false;
  if (activeFilters.key      ?.size > 0 && !activeFilters.key.has(song.key))                          return false;
  return true;
}

// ---- Render songs ----
function renderSongs() {
  let filtered = allSongs.filter(songMatches);
  if (libraryMode === 'favorites') {
    filtered = filtered.filter(song => favoriteTitles.has(song.title));
  } else if (libraryMode === 'recent') {
    const order = new Map(recentTitles.map((title, index) => [title, index]));
    filtered = filtered.filter(song => order.has(song.title))
      .sort((a, b) => order.get(a.title) - order.get(b.title));
  } else {
    // Default view is pinyin-ordered; sort the whole set before paginating.
    filtered = [...filtered].sort((a, b) => a.title.localeCompare(b.title, 'zh'));
  }

  const size = PAGE_SIZE[viewMode];
  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  currentPage = Math.min(Math.max(1, currentPage), totalPages);
  const pageItems = filtered.slice((currentPage - 1) * size, currentPage * size);

  document.getElementById('results-count').textContent = t('resultsCount', filtered.length);
  viewMode === 'grid' ? renderGrid(pageItems) : renderList(pageItems);
  renderPagination(totalPages);
}

function renderPagination(totalPages) {
  const el = document.getElementById('pagination');
  if (totalPages <= 1) { el.style.display = 'none'; el.innerHTML = ''; return; }
  el.style.display = 'flex';
  el.innerHTML = '';

  const btn = (label, page, { disabled = false, active = false } = {}) => {
    const b = document.createElement('button');
    b.className = 'page-btn' + (active ? ' active' : '');
    b.textContent = label;
    b.disabled = disabled;
    if (!disabled && !active) b.addEventListener('click', () => goToPage(page));
    return b;
  };

  el.appendChild(btn('‹', currentPage - 1, { disabled: currentPage === 1 }));
  pageList(currentPage, totalPages).forEach(tok => {
    if (tok === '…') {
      const span = document.createElement('span');
      span.className = 'page-ellipsis';
      span.textContent = '…';
      el.appendChild(span);
    } else {
      el.appendChild(btn(String(tok), tok, { active: tok === currentPage }));
    }
  });
  el.appendChild(btn('›', currentPage + 1, { disabled: currentPage === totalPages }));
}

// Windowed page numbers: first, last, current ±1, with ellipses when there's a gap.
function pageList(cur, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out = [1];
  if (cur > 3) out.push('…');
  for (let i = Math.max(2, cur - 1); i <= Math.min(total - 1, cur + 1); i++) out.push(i);
  if (cur < total - 2) out.push('…');
  out.push(total);
  return out;
}

function goToPage(page) {
  currentPage = page;
  renderSongs();
  document.querySelector('.main-content').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function tagPills(song) {
  return [
    ...song.types.map(v => `<span class="song-tag type-tag">${esc(tagLabel(v))}</span>`),
    song.key  ? `<span class="song-tag key-tag">${esc(song.key)}</span>`   : '',
    ...song.themes.map(v    => `<span class="song-tag">${esc(tagLabel(v))}</span>`),
    ...song.segments.map(v  => `<span class="song-tag segment-tag">${esc(tagLabel(v))}</span>`),
    ...song.observances.map(v => `<span class="song-tag observance-tag">${esc(tagLabel(v))}</span>`),
  ].join('');
}

// A real link to the song (?song=Title), which handleDirectLink resolves on load,
// so titles support right-click / open-in-new-tab.
function songLink(song) {
  return `?song=${encodeURIComponent(song.title)}`;
}

// Left-click opens the modal in place (existing behavior); Ctrl/Cmd/Shift/middle-click
// fall through to the browser so the link opens in a new tab.
function bindSongLink(link, song) {
  if (!link) return;
  link.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) { e.stopPropagation(); return; }
    e.preventDefault();
    e.stopPropagation();
    openModal(song);
  });
}

function renderGrid(filtered) {
  const grid = document.getElementById('song-grid');
  document.getElementById('song-list').style.display = 'none';
  grid.style.display = 'grid';
  if (!filtered.length) { grid.innerHTML = `<div class="no-results">${t('noResults')}</div>`; return; }
  grid.innerHTML = '';
  filtered.forEach(song => {
    const card = document.createElement('div');
    card.className = 'song-card';
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    const inSetlist = setlist.includes(song);
    const favorite = favoriteTitles.has(song.title);
    card.innerHTML = `
      <a class="song-card-title song-link" href="${songLink(song)}">${esc(song.title)}</a>
      ${song.titleEn ? `<div class="song-card-en">${esc(song.titleEn)}</div>` : ''}
      <div class="song-card-tags">${tagPills(song)}</div>
      <button class="favorite-btn ${favorite ? 'active' : ''}" aria-label="${favorite ? t('unfavorite') : t('favorite')} ${esc(song.title)}" title="${favorite ? t('unfavorite') : t('favorite')}">
        ${favorite ? '★' : '☆'}
      </button>
      <button class="add-setlist-btn ${inSetlist ? 'in-setlist' : ''}" title="${inSetlist ? t('removeFromSetlist') : t('addToSetlist')}">
        ${inSetlist ? '−' : '+'}
      </button>
    `;
    card.querySelector('.favorite-btn').addEventListener('click', e => {
      e.stopPropagation();
      toggleFavorite(song);
    });
    card.querySelector('.add-setlist-btn').addEventListener('click', e => {
      e.stopPropagation();
      toggleSetlist(song);
      renderSongs();
      renderSetlistPanel();
    });
    bindSongLink(card.querySelector('.song-link'), song);
    card.addEventListener('click', () => openModal(song));
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') openModal(song); });
    grid.appendChild(card);
  });
}

function renderList(filtered) {
  const listEl = document.getElementById('song-list');
  document.getElementById('song-grid').style.display = 'none';
  listEl.style.display = 'block';
  const sorted = filtered;   // already pinyin-sorted in renderSongs
  if (!sorted.length) { listEl.innerHTML = `<div class="no-results">${t('noResults')}</div>`; return; }
  listEl.innerHTML = `
    <table class="song-table">
      <thead><tr>
        <th>${t('colTitle')}</th><th>${t('colTitleEn')}</th><th>${t('colTags')}</th><th></th>
      </tr></thead>
      <tbody>
        ${sorted.map(song => `
          <tr class="song-row" data-title="${esc(song.title)}">
            <td class="song-row-title"><a class="song-link" href="${songLink(song)}">${esc(song.title)}</a></td>
            <td class="song-row-en">${esc(song.titleEn)}</td>
            <td>${tagPills(song)}</td>
            <td>
              <div class="row-actions">
                <button class="favorite-btn ${favoriteTitles.has(song.title) ? 'active' : ''}" aria-label="${favoriteTitles.has(song.title) ? t('unfavorite') : t('favorite')} ${esc(song.title)}" title="${favoriteTitles.has(song.title) ? t('unfavorite') : t('favorite')}">${favoriteTitles.has(song.title) ? '★' : '☆'}</button>
                <button class="add-setlist-btn ${setlist.includes(song) ? 'in-setlist' : ''}" title="${setlist.includes(song) ? t('removeFromSetlist') : t('addToSetlist')}">
                  ${setlist.includes(song) ? '−' : '+'}
                </button>
              </div>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
  listEl.querySelectorAll('.song-row').forEach(row => {
    const song = sorted.find(s => s.title === row.dataset.title);
    bindSongLink(row.querySelector('.song-link'), song);
    row.addEventListener('click', e => {
      if (e.target.closest('.add-setlist-btn') || e.target.closest('.favorite-btn') || e.target.closest('.song-link')) return;
      openModal(song);
    });
    row.querySelector('.favorite-btn').addEventListener('click', e => {
      e.stopPropagation();
      toggleFavorite(song);
    });
    row.querySelector('.add-setlist-btn').addEventListener('click', e => {
      e.stopPropagation();
      toggleSetlist(song);
      renderSongs();
      renderSetlistPanel();
    });
  });
}

// ---- View toggle ----
function setupViewToggle() {
  document.getElementById('view-grid-btn').addEventListener('click', () => setView('grid'));
  document.getElementById('view-list-btn').addEventListener('click', () => setView('list'));
  // Sync the toggle buttons with the restored view (HTML defaults to grid active).
  document.getElementById('view-grid-btn').classList.toggle('active', viewMode === 'grid');
  document.getElementById('view-list-btn').classList.toggle('active', viewMode === 'list');
}

function setView(mode) {
  viewMode = mode;
  try { localStorage.setItem('viewMode', mode); } catch (e) {}
  document.getElementById('view-grid-btn').classList.toggle('active', mode === 'grid');
  document.getElementById('view-list-btn').classList.toggle('active', mode === 'list');
  currentPage = 1;
  renderSongs();
}

// ---- Pinyin search ----
// Load pinyin-pro lazily (it carries a Han→pinyin dictionary, ~100KB) so it never
// blocks first paint. Once ready, precompute each song's full pinyin ("yesu") and
// initials ("ys") so searching stays instant, then refresh if a query is pending.
function loadPinyin() {
  const s = document.createElement('script');
  s.src = 'vendor/pinyin-pro/index.js';
  s.onload = () => {
    const { pinyin } = window.pinyinPro || {};
    if (!pinyin) return;
    allSongs.forEach(song => {
      song.pinyin         = pinyin(song.title, { toneType: 'none', type: 'array' }).join('').toLowerCase();
      song.pinyinInitials = pinyin(song.title, { pattern: 'first', toneType: 'none', type: 'array' }).join('').toLowerCase();
    });
    if (searchQuery) renderSongs();   // apply pinyin matching to the current query
  };
  s.onerror = () => console.warn('pinyin-pro failed to load; search falls back to 中文/English only.');
  document.head.appendChild(s);
}

// ---- Search ----
function setupSearch() {
  const input = document.getElementById('search-input');
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { searchQuery = input.value.trim(); updateClearButton(); currentPage = 1; renderSongs(); }, 200);
  });
}

// ---- Favorites and recently viewed ----
function reconcileStoredSongs() {
  const valid = new Set(allSongs.map(song => song.title));
  favoriteTitles = new Set([...favoriteTitles].filter(title => valid.has(title)));
  recentTitles = recentTitles
    .filter((title, index) => valid.has(title) && recentTitles.indexOf(title) === index)
    .slice(0, 12);
  persistLibraryState();
}

function persistLibraryState() {
  saveStoredArray('hymnlib:favorites', [...favoriteTitles]);
  saveStoredArray('hymnlib:recent', recentTitles);
}

function setupLibraryModes() {
  document.querySelectorAll('[data-library-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      libraryMode = btn.dataset.libraryMode;
      currentPage = 1;
      updateLibraryModeButtons();
      renderSongs();
    });
  });
  updateLibraryModeButtons();
}

function updateLibraryModeButtons() {
  document.querySelectorAll('[data-library-mode]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.libraryMode === libraryMode);
  });
  const favoritesBtn = document.querySelector('[data-library-mode="favorites"]');
  const recentBtn = document.querySelector('[data-library-mode="recent"]');
  if (favoritesBtn) favoritesBtn.textContent = `☆ ${t('favorites')} ${favoriteTitles.size}`;
  if (recentBtn) recentBtn.textContent = `${t('recent')} ${recentTitles.length}`;
}

function toggleFavorite(song) {
  favoriteTitles.has(song.title) ? favoriteTitles.delete(song.title) : favoriteTitles.add(song.title);
  persistLibraryState();
  updateLibraryModeButtons();
  updateModalFavoriteBtn();
  renderSongs();
}

function recordRecent(song) {
  recentTitles = [song.title, ...recentTitles.filter(title => title !== song.title)].slice(0, 12);
  persistLibraryState();
  updateLibraryModeButtons();
  if (libraryMode === 'recent') renderSongs();
}

function updateModalFavoriteBtn() {
  const btn = document.getElementById('modal-favorite-btn');
  if (!btn || !currentSong) return;
  const favorite = favoriteTitles.has(currentSong.title);
  btn.textContent = favorite ? `★ ${t('favorited')}` : `☆ ${t('favorite')}`;
  btn.classList.toggle('active', favorite);
}

// ---- Direct song link ----
function handleDirectLink() {
  const params = new URLSearchParams(window.location.search);
  const title  = params.get('song');
  if (!title) return;
  const song = allSongs.find(s => s.title === title || s.titleEn === title);
  if (song) openModal(song);
}

// ---- Tag Reference ----
// Glossary of every controlled tag, grouped by sheet category.
function renderTagReference() {
  const panel = document.getElementById('tag-reference');
  const categoryIds = { 类型: 'type', 主题: 'theme', 聚会环节: 'segment', 节期场合: 'observance' };
  panel.innerHTML = Object.entries(CONFIG.TAGS || {}).map(([label, defs]) => {
    const cat = categoryIds[label];
    const counts = cat ? getTagCounts(cat) : new Map();
    const items = Object.entries(defs).map(([tag, meaning]) => {
      const count = counts.get(tag) || 0;
      return `<button type="button" class="ref-item" data-ref-cat="${cat || ''}" data-ref-tag="${esc(tag)}" ${count ? '' : 'disabled'}>
        <span class="ref-term">${esc(tagLabel(tag))} <span class="ref-count">${t('songCount', count)}</span></span>
        <span class="ref-desc">${esc(tagMeaning(tag, meaning))}</span>
      </button>`;
    }).join('');
    return `<section class="ref-group"><h3 class="ref-title">${esc(categoryLabel(label))}</h3><div class="ref-items">${items}</div></section>`;
  }).join('');
}

function setupTagReference() {
  const btn     = document.getElementById('tag-ref-btn');
  const overlay = document.getElementById('tag-reference-overlay');
  const closeBtn = document.getElementById('tag-reference-close');
  const panel   = document.getElementById('tag-reference');
  renderTagReference();

  const open = () => {
    overlay.style.display = 'flex';
    document.body.classList.add('tag-reference-open');
    closeBtn.focus();
  };
  const close = () => {
    overlay.style.display = 'none';
    document.body.classList.remove('tag-reference-open');
    btn.focus();
  };

  // Delegated, so the panel can be re-rendered (e.g. on language change) without rebinding.
  panel.addEventListener('click', e => {
    const item = e.target.closest('.ref-item');
    if (!item || item.disabled) return;
    const cat = item.dataset.refCat;
    const tag = item.dataset.refTag;
    if (!activeFilters[cat]?.has(tag)) {
      activeFilters[cat].add(tag);
      const filterBtn = [...document.querySelectorAll('.tag-btn')]
        .find(candidate => candidate.dataset.filterCat === cat && candidate.dataset.filterTag === tag);
      filterBtn?.classList.add('active');
      updateClearButton();
      currentPage = 1;
      renderSongs();
    }
    close();
  });

  btn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && overlay.style.display !== 'none') close();
  });
}

// ---- Setlist ----
function toggleSetlist(song) {
  const idx = setlist.indexOf(song);
  idx === -1 ? setlist.push(song) : setlist.splice(idx, 1);
  updateSetlistBtn();
}

function updateSetlistBtn() {
  const btn = document.getElementById('setlist-fab');
  btn.textContent = `${t('setlist')} (${setlist.length})`;
  btn.style.display = 'inline-block';
}

// Reflect whether the modal's current song is in the setlist on its toggle button.
function updateModalSetlistBtn() {
  const btn = document.getElementById('modal-setlist-btn');
  if (!currentSong) return;
  const inSetlist = setlist.includes(currentSong);
  btn.textContent = inSetlist ? t('removeFromSetlist') : t('addToSetlist');
  btn.classList.toggle('in-setlist', inSetlist);
}

function renderSetlistPanel() {
  const panel = document.getElementById('setlist-panel');
  const body  = document.getElementById('setlist-body');
  if (!setlist.length) {
    body.innerHTML = `<p class="setlist-empty">${t('setlistEmpty')}</p>`;
    document.getElementById('setlist-download').style.display = 'none';
    document.getElementById('setlist-clear').style.display = 'none';
    return;
  }
  document.getElementById('setlist-download').style.display = 'inline-block';
  document.getElementById('setlist-clear').style.display = 'inline';
  body.innerHTML = '';
  setlist.forEach((song, i) => {
    const item = document.createElement('div');
    item.className = 'setlist-item';
    item.dataset.index = i;
    item.innerHTML = `
      <span class="drag-handle" aria-label="${t('dragToReorder')}">⠿</span>
      <span class="setlist-item-title">${esc(song.title)}</span>
      <button class="setlist-remove" data-index="${i}" aria-label="${t('remove')}">×</button>
    `;
    // Reorder via Pointer Events (works with touch on iOS/iPadOS, where the
    // HTML5 drag-and-drop API never fires) as well as mouse and pen.
    const handle = item.querySelector('.drag-handle');
    handle.addEventListener('pointerdown', e => startDrag(e, item, i));
    // iOS Safari: pointerdown's preventDefault doesn't cancel the native long-press
    // (text selection / callout) or page scroll; a non-passive touchstart does.
    handle.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    handle.addEventListener('contextmenu', e => e.preventDefault());
    item.querySelector('.setlist-remove').addEventListener('click', () => {
      setlist.splice(i, 1);
      renderSetlistPanel();
      renderSongs();
      updateSetlistBtn();
    });
    body.appendChild(item);
  });
}

// Pointer-based drag reorder for the setlist. Unified across mouse/touch/pen.
function startDrag(e, item, srcIndex) {
  e.preventDefault();                 // stop touch-scroll / text-selection stealing the gesture
  dragSrcIndex = srcIndex;
  item.classList.add('dragging');
  document.body.classList.add('setlist-dragging');
  const handle = e.currentTarget;
  handle.setPointerCapture(e.pointerId);   // keep receiving moves even off the element

  // Compute the drop target from the current pointer Y, and paint the marker.
  const update = clientY => {
    clearDropMarkers();
    const over = itemAtY(clientY);
    if (!over) return null;
    const rect  = over.el.getBoundingClientRect();
    const after = clientY > rect.top + rect.height / 2;
    over.el.classList.add(after ? 'drop-after' : 'drop-before');
    return over.index + (after ? 1 : 0);
  };

  let target = update(e.clientY);
  const onMove = ev => { const t = update(ev.clientY); if (t !== null) target = t; };
  const onUp = () => {
    handle.removeEventListener('pointermove', onMove);
    handle.removeEventListener('pointerup', onUp);
    handle.removeEventListener('pointercancel', onUp);
    item.classList.remove('dragging');
    document.body.classList.remove('setlist-dragging');
    clearDropMarkers();
    if (dragSrcIndex !== null && target !== null) {
      let dest = target;
      const moved = setlist.splice(dragSrcIndex, 1)[0];
      if (dragSrcIndex < dest) dest--;   // account for the removed item shifting indices
      setlist.splice(dest, 0, moved);
      renderSetlistPanel();
      renderSongs();
    }
    dragSrcIndex = null;
  };
  handle.addEventListener('pointermove', onMove);
  handle.addEventListener('pointerup', onUp);
  handle.addEventListener('pointercancel', onUp);
}

// Which setlist item sits under this viewport Y (from the current DOM order).
function itemAtY(clientY) {
  const els = [...document.querySelectorAll('#setlist-body .setlist-item')];
  for (let i = 0; i < els.length; i++) {
    const rect = els[i].getBoundingClientRect();
    if (clientY <= rect.bottom) return { el: els[i], index: i };
  }
  return els.length ? { el: els[els.length - 1], index: els.length - 1 } : null;
}

function clearDropMarkers() {
  document.querySelectorAll('.setlist-item.drop-before, .setlist-item.drop-after')
    .forEach(el => el.classList.remove('drop-before', 'drop-after'));
}

function clearSetlist() {
  setlist = [];
  renderSetlistPanel();
  renderSongs();
  updateSetlistBtn();
}

async function downloadSetlistPDF() {
  const btn = document.getElementById('setlist-download');
  btn.textContent = t('merging');
  btn.disabled = true;
  try {
    const { PDFDocument } = await loadPdfLib();
    const merged = await PDFDocument.create();
    for (const song of setlist) {
      if (!song.file) continue;
      try {
        const bytes = await fetch(`scores/${song.file}`).then(r => r.arrayBuffer());
        const pdf   = await PDFDocument.load(bytes);
        const pages = await merged.copyPages(pdf, pdf.getPageIndices());
        pages.forEach(p => merged.addPage(p));
      } catch (e) { console.warn(`Skipped ${song.file}:`, e); }
    }
    const blob = new Blob([await merged.save()], { type: 'application/pdf' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: setlistFileName() });
    a.click();
    URL.revokeObjectURL(a.href);
  } finally {
    btn.textContent = t('downloadMerged');
    btn.disabled = false;
  }
}

// e.g. 诗歌-2026-06-06-5首.pdf
function setlistFileName() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return t('setlistFile', date, setlist.length);
}

// ---- Modal ----
function setupModal() {
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', e => {
    if (e.target === document.getElementById('modal-overlay')) closeModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (document.querySelector('.modal').classList.contains('details-open')) { setDetailsOpen(false); return; }
    closeModal(); closeSetlistPanel(); closeFilterDrawer();
  });

  // Zoom controls
  document.getElementById('pdf-zoom-in').addEventListener('click',  () => changeZoom(0.25));
  document.getElementById('pdf-zoom-out').addEventListener('click', () => changeZoom(-0.25));
  document.getElementById('pdf-fit').addEventListener('click', toggleFitPage);

  // Re-fit pages when the window resizes while the viewer is open
  let resizeTimer;
  window.addEventListener('resize', () => {
    if (!currentPdfDoc || document.getElementById('modal-overlay').style.display === 'none') return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => drawPdf(), 150);
  });

  // Phone bottom sheet (tags / audio / actions). On desktop the footer is always
  // visible and the button is hidden, so this is inert there.
  document.getElementById('modal-details-btn').addEventListener('click', () => setDetailsOpen());
  document.getElementById('modal-sheet-backdrop').addEventListener('click', () => setDetailsOpen(false));

  setupPinchZoom();

  // Setlist FAB + panel
  document.getElementById('setlist-fab').addEventListener('click', () => {
    renderSetlistPanel();
    document.getElementById('setlist-panel').classList.add('open');
  });
  document.getElementById('modal-setlist-btn').addEventListener('click', () => {
    if (!currentSong) return;
    toggleSetlist(currentSong);
    updateModalSetlistBtn();
    renderSongs();
    renderSetlistPanel();
  });
  document.getElementById('modal-favorite-btn').addEventListener('click', () => {
    if (currentSong) toggleFavorite(currentSong);
  });
  document.getElementById('setlist-clear').addEventListener('click', clearSetlist);
  document.getElementById('setlist-panel-close').addEventListener('click', closeSetlistPanel);
  document.getElementById('setlist-download').addEventListener('click', downloadSetlistPDF);
  document.getElementById('setlist-overlay').addEventListener('click', closeSetlistPanel);
}

function setDetailsOpen(open) {
  const modal = document.querySelector('.modal');
  const btn   = document.getElementById('modal-details-btn');
  const next  = open === undefined ? !modal.classList.contains('details-open') : open;
  modal.classList.toggle('details-open', next);
  btn.setAttribute('aria-expanded', next ? 'true' : 'false');
}

// ---- Touch zoom on the score ----
// Pinch scales the rendered pages live via their CSS size (cheap), then re-renders
// crisply at the new zoom when the fingers lift. Double-tap toggles 1x / 2x around
// the tapped point. Scrolling is left to the browser (touch-action: pan-x pan-y).
function setupPinchZoom() {
  const container = document.getElementById('pdf-pages');
  const pointers = new Map();
  let pinch = null;          // { startDist, startZoom, scale, cx, cy, startLeft, startTop, startScrollH }
  let lastTap = { t: 0, x: 0, y: 0 };
  let pinchEndedAt = 0;      // ignore the second finger's lift as a tap

  const dist = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const setLiveScale = scale => {
    container.querySelectorAll('.pdf-page').forEach(c => {
      if (!c.dataset.w) { c.dataset.w = c.style.width; c.dataset.h = c.style.height; }
      c.style.width  = (parseFloat(c.dataset.w) * scale) + 'px';
      c.style.height = (parseFloat(c.dataset.h) * scale) + 'px';
    });
  };
  const clearLive = () => container.querySelectorAll('.pdf-page').forEach(c => { delete c.dataset.w; delete c.dataset.h; });

  container.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !currentPdfDoc) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && !pdfFitPage) {
      const [a, b] = [...pointers.values()];
      const rect = container.getBoundingClientRect();
      pinch = {
        startDist: dist(), startZoom: pdfZoom, scale: 1,
        // pinch midpoint in content coordinates, so zoom stays centred on it
        cx: (a.x + b.x) / 2 - rect.left + container.scrollLeft,
        cy: (a.y + b.y) / 2 - rect.top  + container.scrollTop,
        midX: (a.x + b.x) / 2 - rect.left, midY: (a.y + b.y) / 2 - rect.top,
      };
    }
  });
  container.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!pinch || pointers.size !== 2) return;
    e.preventDefault();
    const raw = dist() / pinch.startDist;
    // clamp so the live preview never exceeds what the renderer allows
    pinch.scale = Math.min(3 / pinch.startZoom, Math.max(0.5 / pinch.startZoom, raw));
    setLiveScale(pinch.scale);
    container.scrollLeft = pinch.cx * pinch.scale - pinch.midX;
    container.scrollTop  = pinch.cy * pinch.scale - pinch.midY;
  }, { passive: false });
  const end = e => {
    pointers.delete(e.pointerId);
    if (pinch && pointers.size < 2) {
      const p = pinch; pinch = null;
      clearLive();
      pdfZoom = Math.round(p.startZoom * p.scale * 20) / 20;   // snap to 5% steps
      updateZoomLabel();
      // keep the pinch midpoint in place after the crisp re-render
      drawPdf().then(() => {
        container.scrollLeft = p.cx * p.scale - p.midX;
        container.scrollTop  = p.cy * p.scale - p.midY;
      });
      lastTap.t = 0;
      pinchEndedAt = Date.now();
      return;
    }
    if (e.type === 'pointerup' && e.pointerType === 'touch' && pointers.size === 0 && currentPdfDoc
        && Date.now() - pinchEndedAt > 400) {
      const now = Date.now();
      if (now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
        lastTap.t = 0;
        doubleTapZoom(e.clientX, e.clientY);
      } else {
        lastTap = { t: now, x: e.clientX, y: e.clientY };
      }
    }
  };
  container.addEventListener('pointerup', end);
  container.addEventListener('pointercancel', end);

  function doubleTapZoom(clientX, clientY) {
    const rect = container.getBoundingClientRect();
    const px = clientX - rect.left + container.scrollLeft;
    const py = clientY - rect.top  + container.scrollTop;
    const from = pdfZoom;
    const to   = pdfFitPage || pdfZoom > 1.05 ? 1 : 2;
    pdfFitPage = false;
    pdfZoom = to;
    updateZoomLabel();
    const ratio = to / from;
    drawPdf().then(() => {
      container.scrollLeft = px * ratio - (clientX - rect.left);
      container.scrollTop  = py * ratio - (clientY - rect.top);
    });
  }
}

function closeSetlistPanel() {
  document.getElementById('setlist-panel').classList.remove('open');
}

function openModal(song) {
  currentSong = song;
  recordRecent(song);
  updateModalSetlistBtn();
  updateModalFavoriteBtn();
  document.getElementById('modal-title-cn').textContent = song.title;
  const enEl = document.getElementById('modal-title-en');
  enEl.textContent   = song.titleEn;
  enEl.style.display = song.titleEn ? 'block' : 'none';

  document.getElementById('modal-tags').innerHTML = tagPills(song);

  const notesEl = document.getElementById('modal-notes');
  notesEl.textContent   = song.notes;
  notesEl.style.display = song.notes ? 'block' : 'none';

  const audioEl = document.getElementById('modal-audio');
  if (song.audioUrl) {
    audioEl.src = song.audioUrl;
    audioEl.style.display = 'block';
  } else {
    audioEl.pause();
    audioEl.removeAttribute('src');
    audioEl.load();           // drop the previous song's audio
    audioEl.style.display = 'none';
  }

  const pages    = document.getElementById('pdf-pages');
  const noPdfMsg = document.getElementById('no-pdf-msg');
  const dlBtn    = document.getElementById('download-btn');
  const openBtn  = document.getElementById('open-btn');
  const controls = document.getElementById('pdf-controls');
  setDetailsOpen(false);

  history.pushState({}, '', `?song=${encodeURIComponent(song.title)}`);
  document.getElementById('modal-overlay').style.display = 'flex';
  document.body.style.overflow = 'hidden';

  if (song.downloadUrl) {
    pages.style.display = 'block';
    noPdfMsg.style.display = 'none';
    dlBtn.href = song.downloadUrl;
    dlBtn.style.display = 'inline-block';
    openBtn.href = song.downloadUrl;
    openBtn.style.display = 'inline-block';
    controls.style.display = 'flex';
    renderPdf(song.downloadUrl);   // overlay is visible now, so width is measurable
  } else {
    pages.innerHTML = '';
    pages.style.display = 'none';
    noPdfMsg.style.display = 'flex';
    dlBtn.style.display = 'none';
    openBtn.style.display = 'none';
    controls.style.display = 'none';
    currentPdfDoc = null;
  }
}

// ---- PDF rendering ----
let currentPdfDoc = null;   // keep the loaded doc so zoom re-renders without refetching
let pdfZoom       = 1;      // multiplier on the fit-to-column-width baseline
let pdfFitPage    = false;  // true = fit whole page in viewport instead of fit-width
const PDF_COLUMN_MAX = 780; // cap the reading column so the score isn't absurdly wide

// Fetch + load a PDF, then draw it. Zoom changes call drawPdf directly (no refetch).
async function renderPdf(url) {
  const token = ++pdfRenderToken;
  const container = document.getElementById('pdf-pages');
  container.innerHTML = `<div class="pdf-loading">${t('pdfLoading')}</div>`;
  pdfZoom = 1;
  pdfFitPage = false;
  updateZoomLabel();
  try {
    const pdfjsLib = await loadPdfJs();
    const pdf = await pdfjsLib.getDocument({ url, enableScripting: false }).promise;
    if (token !== pdfRenderToken) return;   // a newer song was opened; abandon this render
    currentPdfDoc = pdf;
    await drawPdf(token);
  } catch (e) {
    if (token !== pdfRenderToken) return;
    console.error('PDF render failed:', e);
    container.innerHTML = `<div class="pdf-loading">${t('pdfError')}</div>`;
  }
}

// Draw every page of the current doc at the current zoom, stacked for scrolling.
async function drawPdf(token = ++pdfRenderToken) {
  const pdf = currentPdfDoc;
  if (!pdf) return;
  const container = document.getElementById('pdf-pages');
  container.innerHTML = '';
  const dpr    = window.devicePixelRatio || 1;
  const availW = (container.clientWidth  || 800) - 32;   // minus horizontal padding
  const availH = (container.clientHeight || 600) - 48;   // minus vertical padding
  const colW   = Math.min(availW, PDF_COLUMN_MAX);
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    if (token !== pdfRenderToken) return;
    const base = page.getViewport({ scale: 1 });
    const fit  = pdfFitPage
      ? Math.min(availW / base.width, availH / base.height)   // whole page visible
      : (colW / base.width) * pdfZoom;                        // fill the reading column
    const viewport = page.getViewport({ scale: fit * dpr });
    const canvas   = document.createElement('canvas');
    canvas.className = 'pdf-page';
    canvas.width  = viewport.width;
    canvas.height = viewport.height;
    canvas.style.width  = (base.width  * fit) + 'px';   // CSS size = fitted size (dpr is for sharpness only)
    canvas.style.height = (base.height * fit) + 'px';
    container.appendChild(canvas);
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  }
}

function changeZoom(delta) {
  if (!currentPdfDoc) return;
  pdfFitPage = false;
  pdfZoom = Math.min(3, Math.max(0.5, Math.round((pdfZoom + delta) * 100) / 100));
  updateZoomLabel();
  drawPdf();
}

function toggleFitPage() {
  if (!currentPdfDoc) return;
  pdfFitPage = !pdfFitPage;
  if (!pdfFitPage) pdfZoom = 1;
  updateZoomLabel();
  drawPdf();
}

function updateZoomLabel() {
  const el = document.getElementById('pdf-zoom-label');
  if (el) el.textContent = pdfFitPage ? t('fitPage') : (pdfZoom === 1 ? t('fitWidth') : Math.round(pdfZoom * 100) + '%');
}

function closeModal() {
  document.getElementById('modal-overlay').style.display = 'none';
  document.getElementById('modal-audio').pause();     // stop playback on close
  pdfRenderToken++;                                   // cancel any in-flight render
  currentPdfDoc = null;
  document.getElementById('pdf-pages').innerHTML = '';
  document.body.style.overflow = '';
  history.pushState({}, '', window.location.pathname);
}

// ---- Utils ----
function esc(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

document.addEventListener('DOMContentLoaded', init);
