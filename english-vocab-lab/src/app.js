/* ============================================================
   应用外壳：导航、路由、快捷键、初始化
   ============================================================ */

const NAV = [
  { group: '学习', items: [
    ['dashboard', '首页', 'home'],
    ['vocabulary', '单词学习', 'book'],
    ['dictation', '英语听写', 'headphones'],
    ['synonyms', '词汇辨析', 'layers'],
    ['collocations', '词组搭配', 'link'],
    ['sentences', '例句学习', 'quote'],
    ['exercises', '综合练习', 'clipboard']
  ]},
  { group: '教材', items: [
    ['textbooks', '教材中心', 'bookOpen']
  ]},
  { group: '练习与批改', items: [
    ['ocr', '手写作业批改', 'camera'],
    ['mistakes', '错题本', 'alert'],
    ['review', '间隔复习', 'refresh']
  ]},
  { group: '数据', items: [
    ['myvocab', '个人词库', 'library'],
    ['analytics', '学习统计', 'chart'],
    ['history', '历史作业', 'history'],
    ['settings', '设置', 'settings']
  ]}
];

let CURRENT_ROUTE = { name: '', param: '', query: {} };
let LAST_PATH = '';

function parseHash() {
  let h = location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = h.split('?');
  const segs = pathPart.split('/').filter(Boolean);
  const name = segs[0] || 'dashboard';
  const param = segs[1] || '';
  const query = {};
  (queryPart || '').split('&').filter(Boolean).forEach(kv => {
    const [k, v] = kv.split('=');
    const dec = (x) => { try { return decodeURIComponent(x); } catch (e) { return x; } };
    query[dec(k)] = dec(v || '');
  });
  return { name, param, query };
}

function navigate(hash) {
  if (location.hash === hash) renderRoute();
  else location.hash = hash;
}

function renderRoute() {
  if (!STATE.loaded) return;
  if (typeof VIEW_CLEANUP === 'function') { try { VIEW_CLEANUP(); } catch (e) { } VIEW_CLEANUP = null; }
  const route = parseHash();
  const prev = CURRENT_ROUTE.name;
  // 离开练习/听写/复习页时重置进行中的会话，避免下次进入仍停留在旧结果
  if (prev && prev !== route.name) {
    if (prev === 'dictation' && typeof DICT !== 'undefined') DICT = null;
    if (prev === 'review' && typeof REVIEW !== 'undefined') REVIEW = null;
    if (prev === 'exercises' && typeof EX !== 'undefined') EX = null;
    if (typeof Speech !== 'undefined') Speech.stop();
  }
  CURRENT_ROUTE = route;
  let viewName = route.name;
  let view = VIEWS[viewName];
  if (viewName === 'homework') view = VIEWS.history;
  if (viewName === 'synonyms' && route.param) view = VIEWS.synonymGroup;
  if (viewName === 'textbooks' && route.param) view = VIEWS.textbook;
  if (!view) { view = VIEWS.dashboard; viewName = 'dashboard'; }
  const params = { id: route.param, ...route.query };
  const content = $('#content');
  const titleEl = $('#topbar-title');
  const subEl = $('#topbar-sub');
  if (titleEl) titleEl.textContent = view.title || 'English Vocabulary Lab';
  if (subEl) subEl.textContent = { dashboard: '个人学习中心', vocabulary: '词条档案与分类', dictation: '纸笔听写训练', synonyms: '语义边界与语境', collocations: '固定搭配', sentences: '语境中的词汇', exercises: '十种题型', ocr: '识别与智能批改', mistakes: '真实错误记录', review: '间隔重复', myvocab: '导入、编辑与导出', analytics: '长期学习数据', history: '作业归档', settings: '偏好与数据', homework: '作业详情', textbooks: '扫描教材数字化', textbook: '教材目录与词条' }[viewName] || '';
  document.title = `${view.title || '首页'} · English Vocabulary Lab`;
  try {
    content.innerHTML = view.render(params) || '';
    if (view.mount) view.mount(params);
  } catch (e) {
    console.error(e);
    content.innerHTML = `<div class="card pad" style="margin-top:20px"><h2>页面渲染出错</h2><p class="small muted">${esc(e.message)}</p><pre class="mono tiny" style="white-space:pre-wrap;max-height:220px;overflow:auto">${esc(e.stack || '')}</pre><button class="btn" onclick="location.reload()">重新载入</button></div>`;
  }
  updateNav(route);
  updateTopbar();
  const path = location.hash.split('?')[0];
  if (path !== LAST_PATH) window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  LAST_PATH = path;
  document.body.classList.remove('nav-open');
  $('.sidebar')?.classList.remove('open');
  $('#scrim')?.remove();
  closeModal();
}

function updateNav(route) {
  const activeName = route.name === 'homework' ? 'history' : route.name === 'word' ? 'vocabulary' : route.name === 'synonymGroup' ? 'synonyms' : route.name === 'paper' ? 'dictation' : route.name;
  $$('.nav-item[data-route]').forEach(a => a.classList.toggle('active', a.dataset.route === activeName));
  $$('[data-side-badge="mistakes"]').forEach(el => { const n = STATE.mistakes.filter(m => m.status === 'shaky').length; el.textContent = n || ''; el.style.display = n ? '' : 'none'; });
  $$('[data-side-badge="review"]').forEach(el => { const n = SRS.due().length; el.textContent = n || ''; el.style.display = n ? '' : 'none'; });
}

function updateTopbar() {
  const due = SRS.due().length;
  const chip = $('#topbar-due');
  if (chip) {
    chip.innerHTML = `${icon('clock')} ${due ? due + ' 待复习' : '复习已清空'}`;
    chip.className = `btn sm ${due ? 'soft' : 'ghost'}`;
    chip.setAttribute('data-nav', '#/review');
  }
}

function renderShell() {
  const app = $('#app');
  if (!app) return;
  app.innerHTML = `
    <aside class="sidebar" id="sidebar">
      <div class="brand">
        <div class="brand-mark">EV</div>
        <div class="brand-text"><div class="brand-name">English Vocabulary Lab</div><div class="brand-sub">词汇 · 听写 · 智能批改</div></div>
      </div>
      <nav class="nav" aria-label="主导航">
        ${NAV.map(g => `<div class="nav-group-title">${g.group}</div>${g.items.map(([key, label, ico]) => `<a class="nav-item" href="#/${key}" data-route="${key}" data-nav="#/${key}">
          <span class="nav-icon">${icon(ico)}</span><span class="nav-label">${label}</span>
          ${key === 'mistakes' ? '<span class="nav-badge" data-side-badge="mistakes" style="display:none"></span>' : ''}
          ${key === 'review' ? '<span class="nav-badge" data-side-badge="review" style="display:none"></span>' : ''}
        </a>`).join('')}`).join('')}
      </nav>
      <div class="side-foot">
        <button class="nav-item collapse-btn" id="side-collapse" title="折叠侧边栏"><span class="nav-icon">${icon('chevronLeft')}</span><span class="nav-label side-foot-text">折叠侧边栏</span></button>
        <div class="tiny muted" style="padding:6px 10px 2px" id="side-version">本地运行 · v1.0</div>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="btn ghost icon mobile-menu" id="mobile-menu" aria-label="打开导航">${icon('menu')}</button>
        <div><div class="topbar-title" id="topbar-title">首页</div><div class="topbar-sub" id="topbar-sub">个人学习中心</div></div>
        <div class="topbar-spacer"></div>
        <div class="topbar-actions">
          <button class="btn sm ghost" id="topbar-due" data-nav="#/review">${icon('clock')} 待复习</button>
          <button class="btn ghost icon" id="theme-toggle" title="切换主题" aria-label="切换主题">${icon(SETTINGS.theme === 'dark' ? 'sun' : 'moon')}</button>
          <button class="btn ghost icon" id="shortcut-help" title="快捷键" aria-label="快捷键">${icon('keyboard')}</button>
        </div>
      </header>
      <main class="content" id="content"><div class="card pad" style="margin-top:24px"><div class="loading-line"><span class="spinner"></span> 正在读取本地词库与学习记录…</div></div></main>
    </div>
    <div id="toast-host"></div>`;
  applySidebar();
}

function bindShell() {
  $('#side-collapse')?.addEventListener('click', () => {
    SETTINGS.sidebarCollapsed = !SETTINGS.sidebarCollapsed;
    saveSettings({ sidebarCollapsed: SETTINGS.sidebarCollapsed });
    applySidebar();
    const b = $('#side-collapse .nav-icon');
    if (b) b.style.transform = SETTINGS.sidebarCollapsed ? 'rotate(180deg)' : '';
  });
  $('#side-collapse .nav-icon')?.style && ($('#side-collapse .nav-icon').style.transform = SETTINGS.sidebarCollapsed ? 'rotate(180deg)' : '');
  $('#mobile-menu')?.addEventListener('click', () => {
    const sb = $('#sidebar');
    if (!sb) return;
    const open = !sb.classList.contains('open');
    sb.classList.toggle('open', open);
    if (open) {
      const scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.id = 'scrim';
      scrim.addEventListener('click', () => { sb.classList.remove('open'); scrim.remove(); });
      document.body.appendChild(scrim);
    } else $('#scrim')?.remove();
  });
  $('#theme-toggle')?.addEventListener('click', () => {
    saveSettings({ theme: SETTINGS.theme === 'dark' ? 'light' : 'dark' });
    renderRoute();
  });
  $('#shortcut-help')?.addEventListener('click', openShortcutHelp);
  $$('.nav-item[data-route]').forEach(a => a.addEventListener('click', () => {
    // 点击当前所在的练习页时重置会话
    if (a.dataset.route === 'exercises' && CURRENT_ROUTE.name === 'exercises') { EX = null; setTimeout(renderRoute, 0); }
    if (a.dataset.route === 'dictation' && CURRENT_ROUTE.name === 'dictation') { DICT = null; setTimeout(renderRoute, 0); }
    if (a.dataset.route === 'review' && CURRENT_ROUTE.name === 'review') { REVIEW = null; setTimeout(renderRoute, 0); }
    $('#sidebar')?.classList.remove('open');
    $('#scrim')?.remove();
  }));
  // 全局委托
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      e.preventDefault();
      const target = nav.dataset.nav;
      if (target === '#/dictation' && CURRENT_ROUTE.name === 'dictation') DICT = null;
      if (target === '#/review' && CURRENT_ROUTE.name === 'review') REVIEW = null;
      if (target === '#/exercises' && CURRENT_ROUTE.name === 'exercises') EX = null;
      navigate(target);
      return;
    }
    const sp = e.target.closest('[data-speak]');
    if (sp) {
      e.preventDefault(); e.stopPropagation();
      const text = sp.dataset.speak;
      const lang = sp.dataset.lang || SETTINGS.accent;
      const times = +(sp.dataset.times || 1);
      sp.classList.add('playing');
      Speech.playWord(text, { lang, times }).then(() => sp.classList.remove('playing'));
      return;
    }
    const fav = e.target.closest('[data-fav]');
    if (fav) {
      e.preventDefault(); e.stopPropagation();
      const w = wordById(fav.dataset.fav);
      if (w) {
        w.favorite = !w.favorite;
        DB.put('words', w).then(() => {
          toast(w.favorite ? '已收藏' : '已取消收藏', 'ok');
          if (CURRENT_ROUTE.name === 'vocabulary') renderRoute();
          else { fav.style.color = w.favorite ? 'var(--amber)' : ''; }
        });
      }
      return;
    }
    const qd = e.target.closest('[data-quick-dictate]');
    if (qd) {
      e.preventDefault();
      sessionStorage.setItem('evlab.dictate.words', JSON.stringify([qd.dataset.quickDictate]));
      sessionStorage.setItem('evlab.dictate.force', '1');
      navigate('#/dictation');
      return;
    }
    if (e.target.closest('a[href^="#"]')) {
      $('#sidebar')?.classList.remove('open');
      $('#scrim')?.remove();
    }
    if (e.target.closest('[data-print-paper]')) {
      e.preventDefault();
      document.body.classList.add('print-paper');
      setTimeout(() => { window.print(); setTimeout(() => document.body.classList.remove('print-paper'), 800); }, 30);
      return;
    }
    const pa = e.target.closest('[data-paper-audio]');
    if (pa) {
      e.preventDefault();
      const a = STATE.assignments.find(x => x.id === pa.dataset.paperAudio);
      if (a) openPaperAudio(a);
      return;
    }
    const po = e.target.closest('[data-paper-ocr]');
    if (po) {
      e.preventDefault();
      sessionStorage.setItem('evlab.ocr.assignment', po.dataset.paperOcr);
      navigate('#/ocr');
      return;
    }
  });
  document.addEventListener('keydown', onGlobalKey);
}

function onGlobalKey(e) {
  if (e.key === 'Escape') {
    if ($('#modal-host')) { closeModal(); e.preventDefault(); return; }
    const sb = $('#sidebar');
    if (sb?.classList.contains('open')) { sb.classList.remove('open'); $('#scrim')?.remove(); return; }
  }
  const tag = (e.target.tagName || '').toLowerCase();
  const typing = ['input', 'textarea', 'select'].includes(tag) || e.target.isContentEditable;
  const modalOpen = !!$('#modal-host');
  if (typing || modalOpen) return;

  if (e.code === 'Space') {
    e.preventDefault();
    const btn = $('#dict-play') || $('#dict-play-small') || $('#rv-play') || $('#rv-hear') || $('#ex-play') || $('#pd-play');
    if (btn) { btn.click(); return; }
    const sp = $('.prompt-box [data-speak]') || $('.speak-btn[data-speak]');
    if (sp) { sp.click(); return; }
  }
  if (CURRENT_ROUTE.name === 'dictation' && DICT?.stage === 'run') {
    if (e.key === 'ArrowLeft') { const b = $('#dict-prev'); if (b && !b.disabled) b.click(); }
    if (e.key === 'ArrowRight') { const b = $('#dict-next'); if (b && !b.disabled) b.click(); }
  }
  if (/^[1-4]$/.test(e.key)) {
    const opts = $$('.option:not([disabled])');
    const target = opts[+e.key - 1];
    if (target) { target.click(); e.preventDefault(); }
  }
}

function openShortcutHelp() {
  openModal({
    title: '键盘快捷键',
    body: `<div class="stack" style="gap:10px;font-size:13px">
      <div class="row"><span class="kbd">Enter</span><span>提交当前答案（输入框内）</span></div>
      <div class="row"><span class="kbd">Space</span><span>播放发音 / 翻开闪卡（输入框聚焦时不触发）</span></div>
      <div class="row"><span class="kbd">←</span><span class="kbd">→</span><span>听写中切换上一题 / 下一题</span></div>
      <div class="row"><span class="kbd">1</span><span class="kbd">2</span><span class="kbd">3</span><span class="kbd">4</span><span>选择选项</span></div>
      <div class="row"><span class="kbd">Esc</span><span>关闭弹窗或移动端导航</span></div>
    </div>`,
    footer: `<button class="btn primary" data-modal-close>知道了</button>`
  });
}

async function initApp() {
  renderShell();
  bindShell();
  applyTheme();
  await loadAll();
  await Speech.init();
  if (!location.hash) history.replaceState(null, '', '#/dashboard');
  renderRoute();
  if (DB.fallback) toast('IndexedDB 不可用，已降级到 LocalStorage。大图片可能保存失败。', 'warn', 5000);
  setTimeout(() => { if (!Speech.voices.length) console.warn('No speech voices detected'); }, 1500);
  window.addEventListener('hashchange', renderRoute);
  // 存储配额、网络中断等异步失败至少要让用户看到，而不是静默丢失
  window.addEventListener('unhandledrejection', (e) => {
    const msg = (e.reason && (e.reason.message || String(e.reason))) || '未知错误';
    if (/AbortError|aborted/i.test(msg)) return;
    try { console.error('Unhandled rejection:', e.reason); } catch (err) { }
    toast('操作未完成：' + msg, 'bad', 5200);
  });
  const syncPrintClass = () => document.body.classList.toggle('print-paper', !!document.querySelector('#print-root'));
  window.addEventListener('beforeprint', syncPrintClass);
  window.addEventListener('afterprint', () => document.body.classList.remove('print-paper'));
}

document.addEventListener('DOMContentLoaded', initApp);
