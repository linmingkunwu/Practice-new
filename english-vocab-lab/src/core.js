/* ============================================================
   核心：工具函数、图标、存储、发音、判分、复习调度
   ============================================================ */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 图片地址只允许本地 data:image 或 blob:，防止导入备份中的属性注入
const safeImg = (u) => {
  const s = String(u == null ? '' : u).trim();
  if (/^data:image\/(png|jpe?g|webp|gif|bmp);base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return s;
  if (/^blob:https?:\/\//i.test(s) || /^blob:null\//i.test(s)) return s;
  return '';
};
const uid = (p = 'id') => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const todayKey = (d = new Date()) => {
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const dateKeyOffset = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return todayKey(d); };
const fmtDate = (ts, withTime = false) => {
  if (!ts) return '—';
  const d = new Date(ts);
  const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return withTime ? `${s} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : s;
};
const fmtRelative = (ts) => {
  if (!ts) return '—';
  const diff = Date.now() - ts;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)} 天前`;
  return fmtDate(ts);
};
const daysFromNow = (ts) => Math.round((new Date(ts).setHours(0,0,0,0) - new Date().setHours(0,0,0,0)) / 86400000);
const debounce = (fn, ms = 180) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sample = (arr, n) => shuffle(arr).slice(0, n);
const pct = (n) => `${Math.round((n || 0) * 100)}%`;
const avg = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
const groupBy = (arr, fn) => arr.reduce((m, x) => { const k = fn(x); (m[k] = m[k] || []).push(x); return m; }, {});

function highlight(text, term) {
  if (!term) return esc(text);
  const t = String(text);
  const idx = t.toLowerCase().indexOf(String(term).toLowerCase());
  if (idx < 0) return esc(t);
  return esc(t.slice(0, idx)) + '<mark>' + esc(t.slice(idx, idx + term.length)) + '</mark>' + esc(t.slice(idx + term.length));
}

/* ---------------- Icons ---------------- */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-6h6v6"/>',
  book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22V4.5Z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>',
  headphones: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2" y="14" width="4" height="7" rx="1.5"/><rect x="18" y="14" width="4" height="7" rx="1.5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
  quote: '<path d="M9 7H5a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2v1a3 3 0 0 1-3 3"/><path d="M20 7h-4a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2v1a3 3 0 0 1-3 3"/>',
  clipboard: '<path d="M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="m9 13 2 2 4-4"/>',
  camera: '<path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/>',
  alert: '<path d="M10.3 3.6 2.5 17a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.6a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
  library: '<path d="M4 3h4v18H4z"/><path d="M10 3h4v18h-4z"/><path d="m16 4 3.8-1 4.2 17-3.8 1z"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 14 4-5 3 3 5-6"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  play: '<path d="M11 5v14l11-7Z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  volume: '<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 21h16"/>',
  upload: '<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M4 21h16"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  sparkles: '<path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M9 16h6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8Z"/>',
  printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 17h12v4H6z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  flame: '<path d="M12 2c1 4 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1 0 1-2 1-8Z"/>',
  graduation: '<path d="m2 9 10-5 10 5-10 5Z"/><path d="M6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/><path d="M22 9v6"/>',
  wand: '<path d="m15 4 5 5L8 21H3v-5Z"/><path d="m6 3 1 2 2 1-2 1-1 2-1-2-2-1 2-1Z"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
  flip: '<path d="M12 3v18"/><path d="M8 7 4 12l4 5"/><path d="m16 7 4 5-4 5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  lightning: '<path d="M13 2 4 14h6l-1 8 9-12h-6Z"/>',
  shuffle: '<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="M4 4l5 5"/>',
  crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 9-9"/><path d="m17 4 3 3"/><path d="m14 7 3 3"/>',
  bookOpen: '<path d="M12 6c-2-2-4.5-2-7-2v15c2.5 0 5 1 7 2 2-1 4.5-2 7-2V4c-2.5 0-5 0-7 2Z"/><path d="M12 6v15"/>'
};
function icon(name, cls = '') {
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

/* ---------------- Storage ---------------- */
const SETTINGS_KEY = 'evlab.settings.v1';

const DEFAULT_SETTINGS = {
  theme: 'light',
  sidebarCollapsed: false,
  accent: 'us',
  rate: 0.8,
  repeat: 1,
  autoNext: true,
  dailyGoal: 20,
  showPhonetic: true,
  includeCognitive: false,
  ocrProvider: 'gemini',
  geminiModel: 'gemini-3.5-flash-lite',
  geminiEndpoint: 'https://generativelanguage.googleapis.com/v1beta',
  paddleUrl: 'http://127.0.0.1:8868/ocr',
  ocrSpaceEndpoint: 'https://api.ocr.space/parse/image',
  allowCloudUpload: true,
  keepImagesLocal: true,
  /* 硅基流动：OpenAI 兼容端点。模型/地址/代理全部可改，不写死在代码里。 */
  siliconflowEndpoint: 'https://api.siliconflow.cn/v1',
  /* 不设永久默认模型：Qwen2.5-VL-72B-Instruct 已于 2026-04-29 停服。
   * 必须从真实 /models 列表选择，或用户手填；空值会明确报错。 */
  siliconflowModel: '',
  siliconflowProxyUrl: '',
  siliconflowTimeoutMs: 60000,
  siliconflowMaxSide: 2600,
  siliconflowMaxTokens: 8192,
  siliconflowCompact: false,
  siliconflowRetries: 2,
  siliconflowConcurrency: 1,
  siliconflowBatch: 1,
  siliconflowPriceIn: 0,
  siliconflowPriceOut: 0,
  siliconflowBudgetTokens: 0,
  /* 降级链默认为空：不自动切到任何可能收费的通道，必须由用户显式配置顺序 */
  ocrFallbackChain: [],
  /* 默认不允许降级到云端：必须用户显式打开，避免自动产生费用 */
  ocrAllowCloudFallback: false,
  ocrConfidenceThreshold: 0.8,
  ocrPreprocess: { rotate: 0, deshadow: false, binarize: false, perspective: false, columns: false },
  ocrCacheEnabled: true,
  localOnly: false,
  promptActive: 'vocab',
  promptTemplates: {
    vocab: `请识别这张词汇书页面。按原书双栏顺序（先左栏后右栏）逐条输出词头、音标、词性、中文释义、英文释义、例句与译文。不要编造看不清的内容；不确定的字段留空并在 confidence 里标低。输出严格 JSON。`,
    handwriting: `请识别这张图片中的手写中文和英文内容。忠实保留原始书写，不擅自纠正拼写或语法。标记题号与答案对应关系，对不确定字符给出候选并标低置信度。输出严格 JSON，不要凭空补全。`,
    exam: `请识别这张试卷页面。保留题号、题干、选项与手写答案；无法辨认的字符标低置信度并给出候选。不要自动判分或改写答案。输出严格 JSON。`
  },
  promptHistory: [],
  handwritingPrompt: `请识别这张图片中的手写中文和英文内容。尽可能忠实保留原始书写内容，不要擅自纠正拼写、语法或翻译错误。请识别题号、行号和答案对应关系。对不确定的字母、单词和汉字标记低置信度，并提供可能的候选结果。输出结构化 JSON，不要凭空补全无法辨认的内容。

输出格式：
{
  "pages": [{
    "pageNumber": 1,
    "items": [{
      "questionNumber": 1,
      "recognizedText": "example",
      "confidence": 0.93,
      "uncertainCharacters": [],
      "alternatives": [],
      "needsReview": false
    }]
  }]
}`
};

function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return Object.assign({}, DEFAULT_SETTINGS, raw);
  } catch (e) { return { ...DEFAULT_SETTINGS }; }
}
let SETTINGS = loadSettings();

/* 认知层（Part IV）默认不进入学习范围；开关在设置里。 */
function isCognitiveWord(w) { return !!(w && w.vocabularyLayer === 'cognitive'); }
function visibleWords() {
  const list = STATE.words || [];
  return SETTINGS.includeCognitive ? list : list.filter(w => !isCognitiveWord(w));
}
function visibleMistakes(list) {
  const arr = list || [];
  if (SETTINGS.includeCognitive) return arr;
  return arr.filter(m => {
    if (m.type !== 'word') return true;
    const w = (STATE.words || []).find(x => x.id === m.refId);
    return !isCognitiveWord(w);
  });
}
function sanitizeSettingsPatch(patch) {
  if (!patch || typeof patch !== 'object') return {};
  const p = {};
  const num = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, min, max) : def; };
  const url = (v, def) => {
    try { const u = new URL(String(v || '')); if (/^https?:$/.test(u.protocol)) return u.toString().replace(/\/$/, ''); } catch (e) { }
    return def;
  };
  if ('theme' in patch) p.theme = ['light', 'dark'].includes(patch.theme) ? patch.theme : 'light';
  if ('accent' in patch) p.accent = ['us', 'uk'].includes(patch.accent) ? patch.accent : 'us';
  if ('ocrProvider' in patch) p.ocrProvider = ['gemini', 'siliconflow', 'paddle', 'space', 'bridge', 'manual'].includes(patch.ocrProvider) ? patch.ocrProvider : 'gemini';
  if ('rate' in patch) p.rate = num(patch.rate, 0.4, 1.6, 0.8);
  if ('repeat' in patch) p.repeat = Math.round(num(patch.repeat, 1, 3, 1));
  if ('dailyGoal' in patch) p.dailyGoal = Math.round(num(patch.dailyGoal, 5, 200, 20));
  ['sidebarCollapsed', 'autoNext', 'showPhonetic', 'allowCloudUpload', 'keepImagesLocal', 'includeCognitive'].forEach(k => { if (k in patch) p[k] = !!patch[k]; });
  if ('geminiModel' in patch) { const m = String(patch.geminiModel || '').trim(); p.geminiModel = /^[A-Za-z0-9._-]{1,80}$/.test(m) ? m : DEFAULT_SETTINGS.geminiModel; }
  if ('geminiEndpoint' in patch) p.geminiEndpoint = url(patch.geminiEndpoint, DEFAULT_SETTINGS.geminiEndpoint);
  if ('paddleUrl' in patch) p.paddleUrl = patch.paddleUrl ? url(patch.paddleUrl, '') : '';
  if ('ocrSpaceEndpoint' in patch) p.ocrSpaceEndpoint = url(patch.ocrSpaceEndpoint, DEFAULT_SETTINGS.ocrSpaceEndpoint);
  if ('handwritingPrompt' in patch) p.handwritingPrompt = String(patch.handwritingPrompt || '').slice(0, 6000);
  if ('siliconflowEndpoint' in patch) p.siliconflowEndpoint = url(patch.siliconflowEndpoint, DEFAULT_SETTINGS.siliconflowEndpoint);
  if ('siliconflowModel' in patch) { const m = String(patch.siliconflowModel || '').trim(); p.siliconflowModel = /^[A-Za-z0-9._\/:-]{1,120}$/.test(m) ? m : DEFAULT_SETTINGS.siliconflowModel; }
  if ('siliconflowProxyUrl' in patch) p.siliconflowProxyUrl = patch.siliconflowProxyUrl ? url(patch.siliconflowProxyUrl, '') : '';
  if ('siliconflowTimeoutMs' in patch) p.siliconflowTimeoutMs = Math.round(num(patch.siliconflowTimeoutMs, 5000, 600000, DEFAULT_SETTINGS.siliconflowTimeoutMs));
  if ('siliconflowMaxSide' in patch) p.siliconflowMaxSide = Math.round(num(patch.siliconflowMaxSide, 1200, 3000, DEFAULT_SETTINGS.siliconflowMaxSide));
  if ('siliconflowMaxTokens' in patch) p.siliconflowMaxTokens = Math.round(num(patch.siliconflowMaxTokens, 2048, 32768, DEFAULT_SETTINGS.siliconflowMaxTokens));
  if ('siliconflowCompact' in patch) p.siliconflowCompact = !!patch.siliconflowCompact;
  if ('siliconflowRetries' in patch) p.siliconflowRetries = Math.round(num(patch.siliconflowRetries, 0, 5, DEFAULT_SETTINGS.siliconflowRetries));
  if ('siliconflowConcurrency' in patch) p.siliconflowConcurrency = Math.round(num(patch.siliconflowConcurrency, 1, 4, DEFAULT_SETTINGS.siliconflowConcurrency));
  if ('siliconflowBatch' in patch) p.siliconflowBatch = Math.round(num(patch.siliconflowBatch, 1, 8, DEFAULT_SETTINGS.siliconflowBatch));
  if ('siliconflowPriceIn' in patch) p.siliconflowPriceIn = num(patch.siliconflowPriceIn, 0, 100000, 0);
  if ('siliconflowPriceOut' in patch) p.siliconflowPriceOut = num(patch.siliconflowPriceOut, 0, 100000, 0);
  if ('siliconflowBudgetTokens' in patch) p.siliconflowBudgetTokens = Math.round(num(patch.siliconflowBudgetTokens, 0, 100000000, 0));
  if ('ocrFallbackChain' in patch) {
    const allowed = ['gemini', 'siliconflow', 'paddle', 'space', 'bridge', 'manual'];
    p.ocrFallbackChain = Array.isArray(patch.ocrFallbackChain)
      ? [...new Set(patch.ocrFallbackChain.filter(x => allowed.includes(x)))].slice(0, 5) : [];
  }
  if ('ocrAllowCloudFallback' in patch) p.ocrAllowCloudFallback = !!patch.ocrAllowCloudFallback;
  if ('ocrConfidenceThreshold' in patch) p.ocrConfidenceThreshold = num(patch.ocrConfidenceThreshold, 0, 1, DEFAULT_SETTINGS.ocrConfidenceThreshold);
  if ('ocrPreprocess' in patch) {
    const src = patch.ocrPreprocess || {};
    p.ocrPreprocess = {
      rotate: [0, 90, 180, 270].includes(+src.rotate) ? +src.rotate : 0,
      deshadow: !!src.deshadow, binarize: !!src.binarize,
      perspective: !!src.perspective, columns: !!src.columns
    };
  }
  if ('ocrCacheEnabled' in patch) p.ocrCacheEnabled = !!patch.ocrCacheEnabled;
  if ('localOnly' in patch) p.localOnly = !!patch.localOnly;
  if ('promptActive' in patch) p.promptActive = ['vocab', 'handwriting', 'exam'].includes(patch.promptActive) ? patch.promptActive : 'vocab';
  if ('promptTemplates' in patch) {
    const src = patch.promptTemplates || {};
    p.promptTemplates = Object.assign({}, DEFAULT_SETTINGS.promptTemplates);
    ['vocab', 'handwriting', 'exam'].forEach(k => {
      if (src[k] != null) p.promptTemplates[k] = String(src[k]).slice(0, 6000);
    });
  }
  if ('promptHistory' in patch) {
    p.promptHistory = Array.isArray(patch.promptHistory)
      ? patch.promptHistory.filter(x => x && typeof x === 'object').slice(-20).map(x => ({
        id: String(x.id || ''), at: +x.at || Date.now(), key: String(x.key || ''),
        text: String(x.text || '').slice(0, 6000), note: String(x.note || '').slice(0, 120)
      })) : [];
  }
  if ('voiceUS' in patch) p.voiceUS = String(patch.voiceUS || '').slice(0, 200);
  if ('voiceUK' in patch) p.voiceUK = String(patch.voiceUK || '').slice(0, 200);
  return p;
}

function saveSettings(patch = {}) {
  SETTINGS = Object.assign({}, SETTINGS, sanitizeSettingsPatch(patch));
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SETTINGS)); } catch (e) { }
  applyTheme();
}

const IDB_NAME = 'evlab-db';
const IDB_VERSION = 2;
const STORES = ['words', 'phrases', 'groups', 'mistakes', 'assignments', 'homework', 'sessions', 'meta',
  'textbooks', 'bookpages', 'bookimages', 'bookentries', 'bookjobs', 'bookfiles'];

const DB = {
  db: null,
  fallback: false,
  mem: {},
  async open() {
    if (this.db) return this.db;
    if (!('indexedDB' in window)) { this.fallback = true; this.loadFallback(); return null; }
    return new Promise((resolve) => {
      let req;
      try { req = indexedDB.open(IDB_NAME, IDB_VERSION); } catch (e) { this.fallback = true; this.loadFallback(); return resolve(null); }
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        const tx = e.target.transaction;
        STORES.forEach(s => { if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' }); });
        ['bookpages', 'bookimages', 'bookentries', 'bookjobs', 'bookfiles'].forEach(s => {
          try {
            const os = tx.objectStore(s);
            if (!os.indexNames.contains('bookId')) os.createIndex('bookId', 'bookId', { unique: false });
          } catch (err) { }
        });
      };
      req.onsuccess = () => { this.db = req.result; resolve(this.db); };
      req.onerror = () => { this.fallback = true; this.loadFallback(); resolve(null); };
      req.onblocked = () => { this.fallback = true; this.loadFallback(); resolve(null); };
    });
  },
  loadFallback() {
    try { this.mem = JSON.parse(localStorage.getItem('evlab.fallback.v1') || '{}'); } catch (e) { this.mem = {}; }
  },
  saveFallback() {
    try { localStorage.setItem('evlab.fallback.v1', JSON.stringify(this.mem)); return true; }
    catch (e) {
      if (!this._quotaWarned) {
        this._quotaWarned = true;
        try { toast('LocalStorage 空间不足，最新数据未能保存。请改用支持 IndexedDB 的浏览器，或先导出备份。', 'bad', 7000); } catch (err) { }
      }
      return false;
    }
  },
  compactForFallback(store, obj) {
    if (!this.fallback && this.db) return obj;
    if (!obj || typeof obj !== 'object') return obj;
    if (store === 'bookimages') { const o = { ...obj }; delete o.dataUrl; o._imageDropped = true; return o; }
    if (store === 'bookpages') { const o = { ...obj }; delete o.thumb; o._imageDropped = true; return o; }
    if (store === 'homework') { const o = { ...obj }; o.pages = (o.pages || []).map(p => ({ name: p.name, _imageDropped: true })); return o; }
    return obj;
  },
  async all(store) {
    if (this.fallback || !this.db) return (this.mem[store] || []).slice();
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, 'readonly');
      const r = tx.objectStore(store).getAll();
      r.onsuccess = () => res(r.result || []);
      r.onerror = () => rej(r.error);
    });
  },
  async byIndex(store, index, value) {
    if (this.fallback || !this.db) return (this.mem[store] || []).filter(x => x[index] === value);
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, 'readonly');
      const r = tx.objectStore(store).index(index).getAll(value);
      r.onsuccess = () => res(r.result || []);
      r.onerror = () => rej(r.error);
    });
  },
  async get(store, id) {
    if (this.fallback || !this.db) return (this.mem[store] || []).find(x => x.id === id);
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, 'readonly');
      const r = tx.objectStore(store).get(id);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  },
  async put(store, obj) {
    if (this.fallback || !this.db) {
      obj = this.compactForFallback(store, obj);
      this.mem[store] = this.mem[store] || [];
      const i = this.mem[store].findIndex(x => x.id === obj.id);
      if (i >= 0) this.mem[store][i] = obj; else this.mem[store].push(obj);
      this.saveFallback(); return obj;
    }
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, 'readwrite');
      tx.objectStore(store).put(obj);
      tx.oncomplete = () => res(obj);
      tx.onerror = () => rej(tx.error);
    });
  },
  async bulk(store, arr) {
    if (!arr || !arr.length) return;
    if (this.fallback || !this.db) {
      this.mem[store] = this.mem[store] || [];
      const map = new Map(this.mem[store].map(x => [x.id, x]));
      arr.map(x => this.compactForFallback(store, x)).forEach(x => map.set(x.id, x));
      this.mem[store] = Array.from(map.values());
      this.saveFallback(); return;
    }
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      arr.forEach(x => os.put(x));
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  },
  async del(store, id) {
    if (this.fallback || !this.db) {
      this.mem[store] = (this.mem[store] || []).filter(x => x.id !== id);
      this.saveFallback(); return;
    }
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(id);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  },
  async clear(store) {
    if (this.fallback || !this.db) { this.mem[store] = []; this.saveFallback(); return; }
    return new Promise((res, rej) => {
      const tx = this.db.transaction(store, 'readwrite');
      tx.objectStore(store).clear();
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }
};

/* Runtime app state */
const STATE = {
  words: [], phrases: [], groups: [], mistakes: [], assignments: [], homework: [], sessions: [],
  textbooks: [], bookjobs: [],
  loaded: false
};

async function loadAll() {
  await DB.open();
  STATE.words = await DB.all('words');
  STATE.phrases = await DB.all('phrases');
  STATE.groups = await DB.all('groups');
  STATE.mistakes = await DB.all('mistakes');
  STATE.assignments = await DB.all('assignments');
  STATE.homework = await DB.all('homework');
  STATE.sessions = await DB.all('sessions');
  STATE.textbooks = await DB.all('textbooks');
  STATE.bookjobs = await DB.all('bookjobs');
  for (const j of STATE.bookjobs) {
    if (j.status === 'running') { j.status = 'paused'; await DB.put('bookjobs', j); }
  }
  let originPatched = false;
  STATE.words.forEach(w => { if (!w.origin) { w.origin = 'seed'; originPatched = true; } });
  if (originPatched) await DB.bulk('words', STATE.words);
  if (!STATE.words.length) {
    const seeded = SEED_WORDS.map(w => ({ ...w, origin: 'seed', stats: w.stats || { seen: 0, correct: 0, wrong: 0, streak: 0, lastAt: 0 } }));
    await DB.bulk('words', seeded);
    STATE.words = seeded;
  }
  if (!STATE.phrases.length) {
    const seeded = SEED_PHRASES.map(p => ({ ...p, stats: p.stats || { seen: 0, correct: 0, wrong: 0, streak: 0, lastAt: 0 } }));
    await DB.bulk('phrases', seeded);
    STATE.phrases = seeded;
  }
  if (!STATE.groups.length) {
    const seeded = SEED_GROUPS.map(g => ({ ...g }));
    await DB.bulk('groups', seeded);
    STATE.groups = seeded;
  }
  STATE.loaded = true;
}


const wordById = (id) => STATE.words.find(w => w.id === id);
const phraseById = (id) => STATE.phrases.find(p => p.id === id);
const groupById = (id) => STATE.groups.find(g => g.id === id);

function allCategories() {
  const set = new Set(CATEGORIES);
  STATE.words.forEach(w => (w.category || []).forEach(c => { if (c) set.add(c); }));
  return Array.from(set);
}

/* ---------------- Speech ---------------- */
const Speech = {
  voices: [], ready: false, speaking: false, current: null, _token: 0,
  async init() {
    if (!('speechSynthesis' in window)) { this.ready = false; return; }
    const load = () => { this.voices = window.speechSynthesis.getVoices() || []; };
    load();
    if (!this.voices.length) {
      await new Promise(res => {
        let done = false;
        const finish = () => { if (!done) { done = true; load(); res(); } };
        window.speechSynthesis.addEventListener('voiceschanged', finish, { once: true });
        setTimeout(finish, 1200);
      });
    }
    this.ready = this.voices.length > 0;
  },
  supported() { return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window; },
  pick(lang) {
    if (!this.voices.length) this.voices = window.speechSynthesis.getVoices() || [];
    const target = lang === 'uk' ? 'en-GB' : 'en-US';
    const override = lang === 'uk' ? SETTINGS.voiceUK : SETTINGS.voiceUS;
    let v = override ? this.voices.find(x => x.voiceURI === override || x.name === override) : null;
    if (!v) {
      /* 优先本地语音：Google 在线语音在部分网络下根本连不上，表现为“点了没声” */
      v = this.voices.find(x => (x.lang || '').replace('_', '-') === target && x.localService);
      if (!v) v = this.voices.find(x => (x.lang || '').toLowerCase().startsWith('en') && x.localService);
    }
    if (!v) v = this.voices.find(x => (x.lang || '').replace('_', '-') === target);
    if (!v) v = this.voices.find(x => (x.lang || '').toLowerCase().startsWith('en'));
    return v || null;
  },
  /* 在线发音回退：有道词典音频，国内可直连；仅在没有本地英语语音或本地合成失败时使用 */
  playOnline(text, lang) {
    try {
      if (this._audio) { try { this._audio.pause(); } catch (e) { } this._audio = null; }
      const type = lang === 'uk' ? 1 : 2;
      const url = 'https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(String(text)) + '&type=' + type;
      const a = new Audio(url);
      a.preload = 'auto'; a.volume = 1;
      this._audio = a; this.speaking = true; this.current = String(text);
      return new Promise(resolve => {
        let settled = false;
        const finish = ok => { if (settled) return; settled = true; this.speaking = false; this.current = null; resolve(ok); };
        a.onended = () => finish(true);
        a.onerror = () => finish(false);
        a.play().then(() => { }).catch(() => finish(false));
        setTimeout(() => { if (!settled && a.readyState === 0) finish(false); }, 8000);
      });
    } catch (e) { return Promise.resolve(false); }
  },
  stop() {
    this._token++;
    try { window.speechSynthesis.cancel(); } catch (e) { }
    if (this._audio) { try { this._audio.pause(); } catch (e) { } this._audio = null; }
    this.speaking = false;
    this.current = null;
    $$('.speak-btn.playing').forEach(b => b.classList.remove('playing'));
  },
  async speak(text, opts = {}) {
    if (!text) return false;
    if (!this.supported()) { toast('当前浏览器不支持语音合成，请使用 Chrome / Edge / Safari。', 'bad'); return false; }
    const lang = opts.lang || SETTINGS.accent || 'us';
    const rate = clamp(opts.rate || SETTINGS.rate || 0.9, 0.4, 1.6);
    const voice = this.pick(lang);
    /* 只有联网的 Google 语音时直接走在线音频：在国内网络下它必然失败，
       而且 speechSynthesis 不会给出明显错误，用户只看到“点了没声”。 */
    if (!voice || !voice.localService) {
      const ok = await this.playOnline(text, lang);
      if (!ok) toast('没有可用的本地英语语音，在线发音也未连上。请安装英语语音包或检查网络。', 'bad', 6000);
      return ok;
    }
    const token = ++this._token;
    try { window.speechSynthesis.cancel(); } catch (e) { }
    // Chrome 在 cancel 后立即 speak 偶发不发声，让出一次事件循环
    await new Promise(r => setTimeout(r, 60));
    if (token !== this._token) return false;
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang || (lang === 'uk' ? 'en-GB' : 'en-US');
      u.rate = rate;
      u.pitch = 1;
      u.volume = 1;
      let settled = false;
      const done = (ok = true) => {
        if (settled) return;
        settled = true;
        if (this._token === token) { this.speaking = false; this.current = null; }
        resolve(ok);
      };
      u.onend = () => done(true);
      u.onerror = (e) => {
        const fatal = e && e.error && !['interrupted', 'canceled'].includes(e.error);
        if (fatal) console.warn('speech error', e.error);
        /* 本地语音失败时再退到在线音频，避免整页“点了没声” */
        this.playOnline(text, lang).then(ok => done(ok));
      };
      this.speaking = true;
      this.current = text;
      try { window.speechSynthesis.speak(u); } catch (e) { done(); }
      setTimeout(() => { if (!settled && !window.speechSynthesis.speaking) done(); }, 8000);
    });
  },
  async playWord(word, opts = {}) {
    const times = clamp(opts.times || SETTINGS.repeat || 1, 1, 3);
    for (let i = 0; i < times; i++) {
      const ok = await this.speak(word, opts);
      if (!ok) return false;
      if (i < times - 1) await new Promise(r => setTimeout(r, 380));
    }
    return true;
  }
};

/* ---------------- Grading ---------------- */
const GRADING = {
  normalize(s) {
    return String(s == null ? '' : s)
      .replace(/[’‘`´]/g, "'")
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  },
  normKey(s) {
    return this.normalize(s).toLowerCase().replace(/^["“”'']+|["“”'']+$/g, '').replace(/[.,;:!?。，；：！？]+$/g, '').trim();
  },
  damerau(a, b) {
    a = a.toLowerCase(); b = b.toLowerCase();
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[m][n];
  },
  diff(expected, given) {
    const a = this.normalize(expected), b = this.normalize(given);
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1].toLowerCase() === b[j - 2].toLowerCase() && a[i - 2].toLowerCase() === b[j - 1].toLowerCase()) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
    let i = m, j = n; const ops = [];
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && a[i - 1].toLowerCase() === b[j - 1].toLowerCase()) { ops.push({ t: 'same', c: a[i - 1] }); i--; j--; }
      else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) { ops.push({ t: 'sub', e: a[i - 1], g: b[j - 1] }); i--; j--; }
      else if (i > 1 && j > 1 && a[i - 1].toLowerCase() === b[j - 2].toLowerCase() && a[i - 2].toLowerCase() === b[j - 1].toLowerCase() && dp[i][j] === dp[i - 2][j - 2] + 1) {
        ops.push({ t: 'swap', e: a[i - 2] + a[i - 1], g: b[j - 2] + b[j - 1] }); i -= 2; j -= 2;
      }
      else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) { ops.push({ t: 'del', c: a[i - 1] }); i--; }
      else { ops.push({ t: 'ins', c: b[j - 1] }); j--; }
    }
    return ops.reverse();
  },
  diffHtml(expected, given) {
    const ops = this.diff(expected, given);
    return ops.map(o => {
      if (o.t === 'same') return `<span class="same">${esc(o.c)}</span>`;
      if (o.t === 'del') return `<span class="del">${esc(o.c)}</span>`;
      if (o.t === 'ins') return `<span class="ins">${esc(o.c)}</span>`;
      if (o.t === 'sub') return `<span class="del">${esc(o.e)}</span><span class="ins">${esc(o.g)}</span>`;
      if (o.t === 'swap') return `<span class="del">${esc(o.e)}</span><span class="ins">${esc(o.g)}</span>`;
      return '';
    }).join('');
  },
  analyzeSpelling(expected, given) {
    const e = this.normalize(expected), g = this.normalize(given);
    const ops = this.diff(e, g);
    const kinds = new Set(); const notes = [];
    ops.forEach(o => {
      if (o.t === 'del') { kinds.add('漏字'); notes.push(`缺少字母「${o.c}」`); }
      if (o.t === 'ins') { kinds.add('多字'); notes.push(`多写字母「${o.c}」`); }
      if (o.t === 'sub') { kinds.add('错字'); notes.push(`「${o.e}」写成了「${o.g}」`); }
      if (o.t === 'swap') { kinds.add('字母顺序'); notes.push(`「${o.e}」顺序写反`); }
    });
    return { kinds: Array.from(kinds), notes: notes.slice(0, 4), distance: this.damerau(e, g) };
  },
  zhParts(s) {
    return this.normalize(s).split(/[；;，,、/|]|（[^）]*）|\([^)]*\)/).map(x => x.trim()).filter(Boolean);
  },
  zhMatch(expected, given) {
    const ex = this.zhParts(expected), gi = this.zhParts(given);
    if (!gi.length) return { ok: false, partial: false };
    for (const g of gi) {
      for (const e of ex) {
        if (g === e) return { ok: true, partial: false };
        if (g.length >= 2 && e.includes(g)) return { ok: true, partial: true, note: '释义覆盖了核心义项' };
        if (e.length >= 2 && g.includes(e)) return { ok: true, partial: false };
      }
    }
    // 中文近义处理：忽略“的/地/得”等虚词后比对
    const strip = (x) => x.replace(/[的地得了着过]/g, '');
    for (const g of gi) for (const e of ex) {
      if (strip(g) && strip(g) === strip(e)) return { ok: true, partial: false };
    }
    return { ok: false, partial: false };
  },
  tokenize(s) {
    return this.normalize(s).toLowerCase()
      .replace(/[’]/g, "'")
      .replace(/[.,!?;:"“”()\[\]]/g, ' ')
      .split(/\s+/).filter(Boolean);
  },
  sentenceScore(expected, given) {
    const e = this.tokenize(expected), g = this.tokenize(given);
    if (!g.length) return { score: 0, missing: e, extra: [], lcs: 0 };
    const m = e.length, n = g.length;
    // 最长公共子序列：同时约束用词与词序，避免“词都对但顺序全错”被判正确
    const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      dp[i][j] = e[i - 1] === g[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
    const matchedE = new Set(), matchedG = new Set();
    let i = m, j = n;
    while (i > 0 && j > 0) {
      if (e[i - 1] === g[j - 1]) { matchedE.add(i - 1); matchedG.add(j - 1); i--; j--; }
      else if (dp[i - 1][j] >= dp[i][j - 1]) i--;
      else j--;
    }
    const missing = e.filter((_, idx) => !matchedE.has(idx));
    const extra = g.filter((_, idx) => !matchedG.has(idx));
    const bag = a => a.slice().sort().join('\u0001');
    const reordered = missing.length > 0 && missing.length === extra.length && bag(missing) === bag(extra);
    const lcs = dp[m][n];
    return { score: lcs / Math.max(m, n, 1), missing, extra, reordered, lcs, expectedLen: m, givenLen: n };
  },
  grade(item, rawAnswer, opts = {}) {
    const type = item.type || 'word';
    const expected = item.answer || '';
    const given = this.normalize(rawAnswer);
    const base = { expected, given, type, status: 'wrong', errors: [], notes: [], confidence: 1 };
    if (!given) return { ...base, status: 'skipped', notes: ['未作答'] };
    if (item.unconfirmed) return { ...base, status: 'unconfirmed', notes: ['OCR 结果尚未确认'] };
    if (type === 'zh') {
      const m = this.zhMatch(expected, given);
      if (m.ok && !m.partial) return { ...base, status: 'correct', notes: ['释义正确'] };
      if (m.ok && m.partial) return { ...base, status: 'variant', notes: [m.note || '释义基本正确'] };
      const overlap = this.zhParts(given).some(g => this.zhParts(expected).some(e => e.length >= 2 && (g.includes(e.slice(0, 2)) || e.includes(g.slice(0, 2)))));
      return { ...base, status: overlap ? 'partial' : 'wrong', notes: overlap ? ['抓住了部分含义，但不完整'] : ['释义不匹配'], errors: [{ type: '释义错误', detail: `标准释义：${expected}` }] };
    }
    if (type === 'sentence') {
      const s = this.sentenceScore(expected, given);
      const punc = this.normalize(expected).replace(/[^.,!?;:'"()\-]/g, '') !== this.normalize(given).replace(/[^.,!?;:'"()\-]/g, '');
      if (s.score >= 0.999 && !s.missing.length && !s.extra.length) {
        return { ...base, status: 'correct', notes: punc ? ['内容正确；标点与标准答案不同'] : ['句子正确'], errors: punc ? [{ type: '标点', detail: '标点与标准答案不同，通常不影响理解' }] : [] };
      }
      const detail = [];
      if (s.reordered) detail.push('用词相同，但词序与标准答案不同');
      else {
        if (s.missing.length) detail.push(`缺少：${s.missing.slice(0, 8).join(' / ')}`);
        if (s.extra.length) detail.push(`多写：${s.extra.slice(0, 8).join(' / ')}`);
      }
      if (s.score >= 0.6) return { ...base, status: 'partial', notes: [`匹配 ${Math.round(s.score * 100)}%，缺少 ${s.missing.length} 个词，多写 ${s.extra.length} 个词`], errors: [{ type: '句子', detail: detail.join('；') }] };
      return { ...base, status: 'wrong', notes: ['与标准句差异较大'], errors: [{ type: '句子', detail: detail.join('；') || '用词或语序不符' }] };
    }
    // word / phrase
    const exp = this.normKey(expected), giv = this.normKey(given);
    if (exp === giv) {
      const caseIssue = this.normalize(expected).replace(/\s/g, '') !== this.normalize(given).replace(/\s/g, '');
      return { ...base, status: 'correct', notes: [caseIssue ? '正确（大小写与标准答案不同，通常不扣分）' : '拼写正确'] };
    }
    if (opts.allowVariants && (item.variants || []).some(v => this.normKey(v) === giv)) {
      return { ...base, status: 'variant', notes: ['属于可接受的另一种表达'] };
    }
    const a = this.analyzeSpelling(expected, given);
    const zhChars = /[\u4e00-\u9fa5]/.test(given);
    return {
      ...base, status: 'wrong',
      notes: [zhChars ? '答案语言与题目要求不符' : `拼写错误（编辑距离 ${a.distance}）`],
      errors: a.kinds.map((k, i) => ({ type: k, detail: a.notes[i] || '' })),
      spell: a
    };
  }
};

/* ---------------- Spaced repetition ---------------- */
const SRS_INTERVALS = [0, 1, 3, 7, 14, 30];
const SRS = {
  keyFor(item) { return `${item.type || 'word'}:${item.refId || item.answer}`; },
  dueAtFor(index, from = Date.now()) {
    const days = SRS_INTERVALS[clamp(index, 0, SRS_INTERVALS.length - 1)];
    if (days === 0) return from + 10 * 60 * 1000; // 当天 10 分钟后
    const d = new Date(from); d.setDate(d.getDate() + days); return d.getTime();
  },
  async recordResult(item, isCorrect, meta = {}) {
    const key = this.keyFor(item);
    let m = STATE.mistakes.find(x => x.id === key);
    const now = Date.now();
    if (!m) {
      if (isCorrect && !meta.forceTrack) {
        await this.updateWordStats(item, true);
        return null;
      }
      m = {
        id: key, type: item.type || 'word', refId: item.refId || '', prompt: item.prompt || item.answer, answer: item.answer,
        wrongCount: 0, correctCount: 0, streak: 0, lastAt: now, dueAt: now, interval: 0, ease: 2.5,
        firstAt: now, history: [], status: 'learning', source: meta.source || 'practice'
      };
    }
    m.lastAt = now;
    m.prompt = item.prompt || m.prompt;
    m.answer = item.answer || m.answer;
    if (meta.bookId) {
      m.bookId = meta.bookId;
      m.bookTitle = meta.bookTitle || m.bookTitle || '';
      m.lessonId = meta.lessonId || m.lessonId || '';
      m.lessonTitle = meta.lessonTitle || m.lessonTitle || '';
      m.entryId = meta.entryId || m.entryId || '';
      m.bookSources = Array.isArray(m.bookSources) ? m.bookSources : [];
      if (!m.bookSources.some(x => x.bookId === meta.bookId && x.lessonId === (meta.lessonId || ''))) {
        m.bookSources.push({ bookId: meta.bookId, bookTitle: meta.bookTitle || '', lessonId: meta.lessonId || '', lessonTitle: meta.lessonTitle || '', entryId: meta.entryId || '', at: now });
      }
    }
    if (m.history.length > 60) m.history = m.history.slice(-60);
    if (isCorrect) {
      m.correctCount++; m.streak++;
      m.interval = clamp(m.interval + 1, 0, SRS_INTERVALS.length - 1);
      m.dueAt = this.dueAtFor(m.interval, now);
      m.ease = clamp(m.ease + 0.08, 1.3, 2.9);
      m.lastResult = 'correct';
      m.status = m.streak >= 4 && m.interval >= 4 ? 'mastered' : (m.streak >= 2 ? 'basic' : 'learning');
    } else {
      m.wrongCount++; m.streak = 0; m.interval = 0;
      m.dueAt = now;
      m.ease = clamp(m.ease - 0.2, 1.3, 2.9);
      m.lastResult = 'wrong';
      m.status = 'shaky';
    }
    m.history.push({ at: now, ok: isCorrect, given: meta.given || '', source: meta.source || 'practice' });
    const i = STATE.mistakes.findIndex(x => x.id === key);
    if (i >= 0) STATE.mistakes[i] = m; else STATE.mistakes.push(m);
    await DB.put('mistakes', m);
    await this.updateWordStats(item, isCorrect);
    return m;
  },
  async updateWordStats(item, isCorrect) {
    if ((item.type || 'word') !== 'word' || !item.refId) return;
    const w = wordById(item.refId); if (!w) return;
    w.stats = w.stats || { seen: 0, correct: 0, wrong: 0, streak: 0, lastAt: 0 };
    w.stats.seen++; w.stats.lastAt = Date.now();
    if (isCorrect) { w.stats.correct++; w.stats.streak++; } else { w.stats.wrong++; w.stats.streak = 0; }
    const m = STATE.mistakes.find(x => x.id === 'word:' + w.id);
    if (w.stats.seen === 1 && !m) w.status = 'learning';
    if (m) w.status = m.status;
    else if (w.stats.streak >= 4) w.status = 'mastered';
    else if (w.stats.streak >= 2) w.status = 'basic';
    else if (w.stats.wrong > 0) w.status = 'shaky';
    else if (w.stats.seen > 0) w.status = 'learning';
    await DB.put('words', w);
  },
  due(extra = {}) {
    const now = Date.now();
    return visibleMistakes(STATE.mistakes.filter(m => (m.dueAt || 0) <= now))
      .filter(m => !extra.type || m.type === extra.type)
      .sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0));
  },
  todayCount() {
    const t = todayKey();
    return STATE.sessions.filter(s => todayKey(s.at) === t).reduce((n, s) => n + (s.count || 0), 0);
  },
  todayCorrect() {
    const t = todayKey();
    const ss = STATE.sessions.filter(s => todayKey(s.at) === t);
    const total = ss.reduce((n, s) => n + (s.count || 0), 0);
    const correct = ss.reduce((n, s) => n + (s.correct || 0), 0);
    return { total, correct, rate: total ? correct / total : 0 };
  }
};

async function logSession(entry) {
  const s = Object.assign({ id: uid('sess'), at: Date.now(), count: 0, correct: 0, kind: 'practice' }, entry);
  STATE.sessions.push(s);
  await DB.put('sessions', s);
}

/* ---------------- UI helpers ---------------- */
let toastTimer = [];
function toast(msg, type = 'info', ms = 2600) {
  const host = $('#toast-host'); if (!host) return;
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span>${esc(msg)}</span>`;
  host.appendChild(t);
  const timer = setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .2s'; setTimeout(() => t.remove(), 220); }, ms);
  toastTimer.push(timer);
}

function openModal({ title, body, footer = '', wide = false, onMount }) {
  closeModal();
  const host = document.createElement('div');
  host.className = 'modal-host';
  host.id = 'modal-host';
  host.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
    <div class="modal-h"><h3>${esc(title)}</h3><button class="btn ghost icon sm" data-modal-close aria-label="关闭">${icon('x')}</button></div>
    <div class="modal-b">${body}</div>
    ${footer ? `<div class="modal-f">${footer}</div>` : ''}
  </div>`;
  document.body.appendChild(host);
  host.addEventListener('click', (e) => { if (e.target === host) closeModal(); });
  $$('[data-modal-close]', host).forEach(b => b.addEventListener('click', closeModal));
  if (onMount) onMount(host);
  return host;
}
function closeModal() { const h = $('#modal-host'); if (h) h.remove(); }

function confirmDialog(msg, { danger = false, okText = '确定', title = '请确认' } = {}) {
  return new Promise(resolve => {
    const host = openModal({
      title,
      body: `<p style="margin:0;color:var(--text-2)">${esc(msg)}</p>`,
      footer: `<button class="btn" data-modal-close>取消</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cf-ok">${esc(okText)}</button>`
    });
    $('#cf-ok', host).addEventListener('click', () => { closeModal(); resolve(true); });
    host.addEventListener('click', (e) => { if (e.target === host || e.target.closest('[data-modal-close]')) resolve(false); });
  });
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } catch (e) { }
  ta.remove();
  return Promise.resolve();
}

function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
}

function ensurePdfWorker() {
  if (!window.pdfjsLib) return false;
  if (window.pdfjsLib.GlobalWorkerOptions.workerSrc) return true;
  const b64 = window.__PDF_WORKER_B64;
  if (!b64) return false;
  try {
    // file:// 下 Chrome 会拒绝 blob worker；data URL worker 不触发本地资源限制
    let url;
    if (location.protocol === 'file:') {
      url = 'data:text/javascript;base64,' + b64;
    } else {
      const bin = atob(b64); const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      url = URL.createObjectURL(new Blob([arr], { type: 'text/javascript' }));
    }
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = url;
    window.__pdfWorkerUrl = url;
    return true;
  } catch (e) { return false; }
}

function readAsDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
function blobToDataURL(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}

function emptyState(title, desc, action = '') {
  return `<div class="empty">${icon('bookOpen')}<div class="empty-title">${esc(title)}</div><div class="small">${esc(desc)}</div>${action ? `<div style="margin-top:14px">${action}</div>` : ''}</div>`;
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', SETTINGS.theme === 'dark' ? 'dark' : 'light');
  document.documentElement.style.colorScheme = SETTINGS.theme === 'dark' ? 'dark' : 'light';
}

/* CSV */
function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c === '\r') { }
    else cell += c;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
function toCSV(rows) {
  return rows.map(r => r.map(c => {
    const s = String(c == null ? '' : c);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\r\n');
}
