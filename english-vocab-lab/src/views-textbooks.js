/* ============================================================
   教材中心 / 教材详情 / 目录 / 页面识别 / 校对 / 学习入口
   ============================================================ */

let TB_UI = {
  tab: 'overview',
  selectedPages: new Set(),
  proof: { q: '', lesson: '', status: 'all', page: 1, selected: new Set() },
  queue: { type: 'all', page: 1, perPage: 10, q: '', viewed: new Set() },
  progress: { lesson: '', stage: 'all' }
};

const TB_PROVIDER_LABEL = {
  gemini: 'Gemini 视觉', siliconflow: '硅基流动', paddle: 'PaddleOCR 本地',
  space: 'OCR.space', bridge: '外部桥接', manual: '手动录入'
};

/* pageType 是模型返回的英文枚举；界面必须给中文，否则用户只看到一串代码 */
const TB_PAGE_TYPE_LABEL = {
  vocabulary_lesson: '词汇正文页', wordlist_preview: '预习词表页', toc: '目录页',
  exam_exercise: '考题/练习页', cognitive_wordlist: '认知词汇简表', appendix: '附录',
  index: '索引页', cover_frontmatter: '封面 / 前言 / 使用说明', other: '其他页面'
};

const TB_TABS = [
  ['overview', '概览', 'chart'], ['toc', '目录结构', 'layers'], ['pages', '页面与识别', 'file'],
  ['proofread', '词条校对', 'clipboard'], ['review', '跨页与未分配校对', 'link'],
  ['queue', '人工校对队列', 'check'], ['progress', '校对总览与正式词库', 'target'],
  ['study', '学习与听写', 'headphones']
];

function tbGo(bookId, tab) { location.hash = `#/textbooks/${bookId}?tab=${tab}`; }

function tbPageStatus(p) {
  if (!p) return ['muted', '未知'];
  if (p.textQuality && p.textQuality.ok === false && p.ocrStatus !== 'done') return ['warn', '文字层不可信'];
  if (p.hasText && (p.ocrStatus === 'text' || !p.ocrStatus)) return ['info', '文字层'];
  if (p.ocrStatus === 'done') return ['ok', '已识别'];
  if (p.ocrStatus === 'failed') return ['bad', '失败'];
  if (p.ocrStatus === 'processing') return ['warn', '处理中'];
  return ['muted', '待识别'];
}

function tbEntryStatus(e) {
  /* 批量导入 / 自动核对 / 人工核对必须三种徽标，不能混成一个“已确认” */
  const rs = p1DeriveReviewStatus(e);
  if (e.confirmed) {
    if (e.confirmedBy === 'bulk_import') {
      if (rs === 'auto_checked') return ['info', '自动核对'];
      if (rs === 'verified') return e.verifiedBy === 'user' ? ['ok', '人工核对'] : ['ok', '原图核对'];
      if (rs === 'in_review') return ['warn', '待人工核对'];
      return ['warn', '批量导入'];
    }
    return ['ok', '已确认'];
  }
  if (rs === 'verified') return e.verifiedBy === 'user' ? ['ok', '已核对'] : ['ok', '原图核对'];
  if (rs === 'auto_checked') return ['info', '自动核对'];
  if (rs === 'in_review') return ['warn', '待人工核对'];
  if (e.confidence < 0.8 || e.needsReview) return ['warn', '低置信度'];
  return ['muted', '待确认'];
}

function tbShellHead(book) {
  return `<div class="row" style="margin-bottom:10px"><a href="#/textbooks" class="small row back-link" style="gap:4px">${icon('chevronLeft')} 教材中心</a></div>
  ${pageHead(book.title, `${esc(book.publisher || '出版社未填写')} · ${esc(book.edition || '版次未填写')} · ${esc(book.level || '自定义')}${book.isbn ? ' · ISBN ' + esc(book.isbn) : ''}`, `
    <button class="btn" data-tb-edit="${book.id}">${icon('edit')} 编辑信息</button>
    <button class="btn primary" data-tb-pdf="${book.id}">${icon('upload')} 导入 PDF</button>`)}
  <div class="tabs" style="margin-bottom:16px">
    ${TB_TABS.map(([k, label, ico]) => `<button class="tab ${TB_UI.tab === k ? 'active' : ''}" data-tb-tab="${k}">${icon(ico)} ${label}</button>`).join('')}
  </div>`;
}

VIEWS.textbooks = {
  title: '教材中心',
  render() {
    const books = TB.books();
    const activeJobs = STATE.bookjobs.filter(j => j.status === 'running' || j.status === 'paused');
    return `
    ${pageHead('教材中心', '把自行扫描的正版词汇教材转换为带原书目录、Lesson 与顺序的个人数字教材。不同版次以实际上传 PDF 为准。', `
      <button class="btn" data-tb-template="专四">${icon('bookOpen')} 新建专四教材</button>
      <button class="btn" data-tb-template="专八">${icon('bookOpen')} 新建专八教材</button>
      <button class="btn primary" data-tb-new="pdf">${icon('upload')} 从 PDF 新建</button>`)}
    ${activeJobs.length ? `<div class="card pad" style="margin-bottom:16px;border-color:color-mix(in srgb,var(--amber) 35%,var(--border))">
      <div class="row wrap"><span class="badge warn">有未完成的识别任务</span><span class="small muted">${activeJobs.length} 个教材任务可继续</span><span class="spacer"></span>${activeJobs.slice(0, 3).map(j => { const b = TB.getBook(j.bookId); return `<button class="btn sm" data-tb-open-job="${j.bookId}">${esc(b ? b.title : '教材')} · ${j.status === 'paused' ? '继续' : '查看'}</button>`; }).join('')}</div>
    </div>` : ''}
    <div class="grid" style="grid-template-columns:minmax(0,1fr) 320px;align-items:start">
      <div>
        ${books.length ? `<div class="grid g2">${books.map(b => {
          const s = b.stats || {};
          const progress = tbBookProgress(b);
          return `<article class="card card-hover" style="overflow:hidden">
            <div style="display:flex;gap:14px;padding:14px">
              <div style="width:96px;height:130px;flex:0 0 96px;border-radius:8px;overflow:hidden;background:var(--surface-3);border:1px solid var(--border)">
                ${b.cover ? `<img src="${safeImg(b.cover)}" alt="" style="width:100%;height:100%;object-fit:cover">` : `<div class="empty" style="padding:24px 6px">${icon('bookOpen')}</div>`}
              </div>
              <div style="flex:1;min-width:0">
                <div class="row" style="align-items:flex-start"><a href="#/textbooks/${b.id}" style="flex:1;min-width:0;color:inherit;text-decoration:none"><h2 style="font-size:16px;line-height:1.4">${esc(b.title)}</h2></a><button class="btn sm ghost" data-tb-menu="${b.id}">${icon('settings')}</button></div>
                <div class="tiny muted" style="margin-top:2px">${esc(b.publisher || '')}${b.edition ? ' · ' + esc(b.edition) : ''}</div>
                <div class="chip-row" style="margin-top:8px"><span class="badge info">${s.pages || 0} 页</span><span class="badge">${s.entries || 0} 词条</span><span class="badge ${s.confirmed ? 'ok' : 'muted'}">已确认 ${s.confirmed || 0}</span></div>
                <div class="row" style="margin-top:9px"><div class="progress slim" style="flex:1"><i style="width:${progress}%"></i></div><span class="tiny muted" style="margin-left:6px">${progress}%</span></div>
                <div class="row" style="margin-top:8px"><a class="small" href="#/textbooks/${b.id}">打开教材 ${icon('arrowRight')}</a><span class="spacer"></span><button class="btn sm soft" data-tb-pdf="${b.id}">导入 PDF</button></div>
              </div>
            </div>
          </article>`;
        }).join('')}</div>` : emptyState('还没有教材', '先新建教材，再上传自己扫描的 PDF。系统不会下载或附带任何教材内容。', `<button class="btn primary" data-tb-new="pdf">${icon('upload')} 从 PDF 新建</button>`)}
      </div>
      <div class="stack">
        <div class="card">
          <div class="card-h"><h3>导入流程</h3></div>
          <div class="card-b small" style="line-height:1.9;color:var(--text-2)">
            <div><b>1.</b> 新建教材并填写实际版次信息</div>
            <div><b>2.</b> 上传扫描 PDF，选择页面范围</div>
            <div><b>3.</b> 文字型页面直接提取，图片型页面分批 OCR</div>
            <div><b>4.</b> 校对词条、修改目录与 Lesson 页码</div>
            <div><b>5.</b> 确认词条，按 Lesson 开始听写</div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><h3>隐私与版权</h3></div>
          <div class="card-b small" style="line-height:1.75;color:var(--text-2)">
            <p>PDF、页面图片和词条默认保存在本机 IndexedDB。云端识别前会二次确认，可切换纯本地模式。</p>
            <p class="muted" style="margin-bottom:0">仅用于管理你自行取得的教材资料。不要公开分发未经授权的完整教材数字化内容。</p>
          </div>
        </div>
      </div>
    </div>`;
  },
  mount() {
    $$('[data-tb-new]').forEach(b => b.addEventListener('click', () => tbOpenBookModal({ withPdf: true })));
    $$('[data-tb-template]').forEach(b => b.addEventListener('click', () => tbOpenBookModal({ level: b.dataset.tbTemplate, withPdf: true })));
    $$('[data-tb-pdf]').forEach(b => b.addEventListener('click', () => tbPickPdf(b.dataset.tbPdf)));
    $$('[data-tb-edit]').forEach(b => b.addEventListener('click', () => tbOpenBookModal({ book: TB.getBook(b.dataset.tbEdit) })));
    $$('[data-tb-menu]').forEach(b => b.addEventListener('click', () => tbOpenBookMenu(TB.getBook(b.dataset.tbMenu))));
    $$('[data-tb-open-job]').forEach(b => b.addEventListener('click', () => { TB_UI.tab = 'pages'; location.hash = `#/textbooks/${b.dataset.tbOpenJob}?tab=pages`; }));
  }
};

function tbOpenBookMenu(book) {
  const host = openModal({
    title: book.title,
    body: `<div class="stack" style="gap:9px">
      <button class="btn" data-menu-act="open">${icon('bookOpen')} 打开教材</button>
      <button class="btn" data-menu-act="pdf">${icon('upload')} 导入/追加 PDF</button>
      <button class="btn" data-menu-act="edit">${icon('edit')} 编辑教材信息</button>
      <button class="btn danger" data-menu-act="delete">${icon('trash')} 删除教材</button>
    </div>`,
    footer: `<button class="btn" data-modal-close>关闭</button>`
  });
  $$('[data-menu-act]', host).forEach(b => b.addEventListener('click', async () => {
    closeModal();
    if (b.dataset.menuAct === 'open') location.hash = `#/textbooks/${book.id}`;
    if (b.dataset.menuAct === 'pdf') tbPickPdf(book.id);
    if (b.dataset.menuAct === 'edit') tbOpenBookModal({ book });
    if (b.dataset.menuAct === 'delete') await tbDeleteBook(book);
  }));
}

function tbOpenBookModal({ book = null, withPdf = false, level = '自定义' } = {}) {
  const isNew = !book;
  const b = book || { title: '', publisher: '华研外语', edition: '', isbn: '', level: level || '自定义', description: '' };
  const host = openModal({
    title: isNew ? '新增教材' : '编辑教材信息',
    wide: true,
    body: `<div class="form-grid">
      <div class="field full"><label>教材名称 *</label><input class="input" id="tb-title" value="${esc(b.title)}" placeholder="例如：英语专四词汇突破 8000（乱序版）"></div>
      <div class="field"><label>出版社</label><input class="input" id="tb-publisher" value="${esc(b.publisher || '')}"></div>
      <div class="field"><label>版次 / 年份</label><input class="input" id="tb-edition" value="${esc(b.edition || '')}" placeholder="以你手中的实际版本为准"></div>
      <div class="field"><label>ISBN</label><input class="input" id="tb-isbn" value="${esc(b.isbn || '')}" placeholder="能看到时填写"></div>
      <div class="field"><label>词汇等级</label><select class="select" id="tb-level">${['专四', '专八', '四级', '六级', '考研', '雅思', '托福', '自定义'].map(x => `<option ${b.level === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="field full"><label>备注</label><textarea class="textarea" id="tb-desc" style="min-height:60px">${esc(b.description || '')}</textarea></div>
      ${isNew && withPdf ? `<div class="field full"><label>扫描版 PDF（可选，保存后开始导入）</label><input class="input" type="file" id="tb-new-pdf" accept="application/pdf,.pdf"><div class="hint">PDF 默认保存在本机 IndexedDB，不会自动上传。</div></div>` : ''}
    </div>
    <div class="hint" style="margin-top:10px">不同出版年份、版次的 Part/Lesson、词汇和页码可能不同。系统只以你上传的 PDF 为准，不预置任何课程数量。</div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="tb-save-book">${isNew ? '创建教材' : '保存'}</button>`
  });
  $('#tb-save-book', host).addEventListener('click', async () => {
    const title = $('#tb-title', host).value.trim();
    if (!title) { toast('请填写教材名称', 'warn'); return; }
    const patch = {
      title, publisher: $('#tb-publisher', host).value.trim(), edition: $('#tb-edition', host).value.trim(),
      isbn: $('#tb-isbn', host).value.trim(), level: $('#tb-level', host).value, description: $('#tb-desc', host).value.trim()
    };
    const target = book || await TB.createBook(patch);
    if (book) { Object.assign(book, patch); await TB.saveBook(book); }
    closeModal();
    if (isNew) {
      toast('教材已创建', 'ok');
      const file = $('#tb-new-pdf', host)?.files?.[0];
      location.hash = `#/textbooks/${target.id}`;
      if (file) setTimeout(() => tbConfirmPdfImport(target, file), 300);
    } else { toast('已保存', 'ok'); renderRoute(); }
  });
}

async function tbDeleteBook(book) {
  if (!await confirmDialog(`删除《${book.title}》及其页面、词条和原始 PDF？\n已合并到全局词库的其他教材来源会保留。`, { danger: true, okText: '删除教材' })) return;
  await TB.deleteBook(book.id, { keepMaster: true });
  toast('教材已删除', 'ok');
  location.hash = '#/textbooks';
}

/* ---------------- PDF 导入 ---------------- */
function tbPickPdf(bookId) {
  const book = TB.getBook(bookId);
  if (!book) return;
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'application/pdf,.pdf';
  input.addEventListener('change', async () => {
    const f = input.files[0]; if (!f) return;
    await tbConfirmPdfImport(book, f);
  });
  input.click();
}

async function tbConfirmPdfImport(book, file) {
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { toast('请选择 PDF 文件', 'bad'); return; }
  if (file.size > 260 * 1024 * 1024) { toast('PDF 超过 260MB，建议先拆分后再导入', 'bad'); return; }
  const host = openModal({
    title: '导入 PDF · ' + file.name,
    wide: false,
    body: `<div class="loading-line" id="tb-pdf-loading"><span class="spinner"></span> 正在加载 PDF 解析库并读取页数…首次需要联网</div><div id="tb-pdf-form"></div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="tb-pdf-start" disabled>开始导入</button>`
  });
  let pdf;
  try { pdf = await tbOpenPdf(file); }
  catch (e) { $('#tb-pdf-loading', host).innerHTML = `<span style="color:var(--red)">${esc(e.message)}</span>`; return; }
  const total = pdf.numPages;
  const existing = await TB.pages(book.id);
  const startNo = existing.length ? Math.max(...existing.map(p => p.pageNo)) + 1 : 1;
  $('#tb-pdf-loading', host).remove();
  $('#tb-pdf-form', host).innerHTML = `<div class="card pad" style="background:var(--surface-2);margin-bottom:14px">
      <div class="row wrap"><span class="badge info">${total} 页</span><span class="badge">${(file.size / 1048576).toFixed(1)} MB</span><span class="badge ${existing.length ? 'warn' : 'muted'}">${existing.length ? '追加到现有教材' : '新教材'}</span></div>
      <div class="small muted" style="margin-top:7px">将导入为第 ${startNo}—${startNo + total - 1} 页。每一页会保存缩略图与原图；文字型页面直接提取，图片型页面稍后分批 OCR。</div>
    </div>
    <div class="form-grid">
      <div class="field"><label>起始 PDF 页</label><input class="input" type="number" id="tb-pdf-from" min="1" max="${total}" value="1"></div>
      <div class="field"><label>结束 PDF 页</label><input class="input" type="number" id="tb-pdf-to" min="1" max="${total}" value="${total}"></div>
    </div>
    <div class="hint" style="margin-top:8px">建议先导入 5—20 页验证版式和词条提取，再导入整本。追加多个 PDF 时页码会连续保留。</div>`;
  const start = $('#tb-pdf-start', host); start.disabled = false;
  start.addEventListener('click', async () => {
    const from = clamp(+$('#tb-pdf-from', host).value || 1, 1, total);
    const to = clamp(+$('#tb-pdf-to', host).value || total, from, total);
    closeModal();
    const prog = openModal({
      title: '正在导入 PDF',
      body: `<div class="progress" id="tb-import-progress"><i style="width:0%"></i></div>
        <div class="row" style="margin-top:10px"><span class="small muted" id="tb-import-text">准备中…</span><span class="spacer"></span><span class="mono small" id="tb-import-pct">0%</span></div>
        <div class="hint" style="margin-top:8px">导入期间可以关闭此窗口，任务会在后台继续；完成后会提示结果。</div>`,
      footer: `<button class="btn" data-modal-close>后台继续</button>`
    });
    const onProgress = ({ current, total, pageNo, phase }) => {
      const pct = Math.round(current / total * 100);
      const bar = $('#tb-import-progress i', prog); if (bar) bar.style.width = pct + '%';
      const t = $('#tb-import-text', prog); if (t) t.textContent = `正在处理第 ${pageNo} 页（${current}/${total}）`;
      const p = $('#tb-import-pct', prog); if (p) p.textContent = pct + '%';
    };
    try {
      const r = await tbImportPdf(book, file, { from, to, onProgress });
      closeModal();
      TB.invalidate(book.id);
      await TB.recount(book);
      const msg = [`导入完成：${r.pages} 页`, `提取 ${r.entries} 个词条`, `待 OCR ${r.needsOcr} 页`, `目录项 ${r.toc} 条`];
      if (r.textLayerStatus === 'pseudo') msg.push('检测到整本伪文字层，已全部转入 OCR 队列');
      else if (r.garbled) msg.push(`${r.garbled} 页文字层不可信已转 OCR 队列`);
      if (r.lessonStatus === 'unassigned') msg.push('课程边界待确认');
      toast(msg.join('，'), r.garbled || r.lessonStatus === 'unassigned' ? 'warn' : 'ok', 7000);
      location.hash = `#/textbooks/${book.id}?tab=${r.needsOcr ? 'pages' : 'proofread'}`;
      renderRoute();
    } catch (e) {
      closeModal();
      try { await TB.recount(book); } catch (err) { }
      const msg = /quota|storage/i.test(e.message) ? '本地存储空间不足。请删除部分教材原图或原始 PDF，或减少一次导入的页数。' : e.message;
      toast('导入失败：' + msg, 'bad', 7000);
    }
  });
}

/* ---------------- Textbook detail ---------------- */
VIEWS.textbook = {
  title: '教材详情',
  render(params) {
    const book = TB.getBook(params.id);
    if (!book) return pageHead('教材不存在') + emptyState('找不到这本教材', '它可能已被删除。', `<button class="btn" data-nav="#/textbooks">返回教材中心</button>`);
    const tab = TB_TABS.some(t => t[0] === params.tab) ? params.tab : 'overview';
    if (TB_UI.bookId !== book.id) {
      TB_UI.bookId = book.id;
      TB_UI.selectedPages = new Set();
      TB_UI.proof = { q: '', lesson: '', status: 'all', page: 1, selected: new Set() };
      /* 换教材时清掉「已查看差异」的记忆，避免把上一本的查看记录带过来绕过批量确认闸门 */
      TB_UI.queue = { type: 'all', page: 1, perPage: 10, q: '', viewed: new Set() };
      TB_UI.progress = { lesson: '', stage: 'all' };
    }
    TB_UI.tab = tab;
    if (!TB_CACHE[book.id]?.loaded) {
      TB.loadBookData(book.id).then(() => renderRoute());
      return tbShellHead(book) + `<div class="card pad"><div class="loading-line"><span class="spinner"></span> 正在读取教材页面与词条…</div></div>`;
    }
    const cache = TB_CACHE[book.id];
    const content = tab === 'overview' ? tbRenderOverview(book, cache)
      : tab === 'toc' ? tbRenderToc(book, cache)
        : tab === 'pages' ? tbRenderPages(book, cache)
          : tab === 'proofread' ? tbRenderProofread(book, cache)
            : tab === 'review' ? tbRenderReview(book, cache)
              : tab === 'queue' ? tbRenderQueue(book, cache)
                : tab === 'progress' ? tbRenderProgress(book, cache)
                  : tbRenderStudy(book, cache);
    return tbShellHead(book) + content;
  },
  mount(params) {
    const book = TB.getBook(params.id);
    if (!book) return;
    $$('[data-tb-tab]').forEach(b => b.addEventListener('click', () => tbGo(book.id, b.dataset.tbTab)));
    $$('[data-tb-pdf]').forEach(b => b.addEventListener('click', () => tbPickPdf(b.dataset.tbPdf)));
    $$('[data-tb-edit]').forEach(b => b.addEventListener('click', () => tbOpenBookModal({ book })));
    if (TB_UI.tab === 'overview') tbMountOverview(book);
    if (TB_UI.tab === 'toc') tbMountToc(book);
    if (TB_UI.tab === 'pages') tbMountPages(book);
    if (TB_UI.tab === 'proofread') tbMountProofread(book);
    if (TB_UI.tab === 'review') tbMountReview(book);
    if (TB_UI.tab === 'queue') tbMountQueue(book);
    if (TB_UI.tab === 'progress') tbMountProgress(book);
    if (TB_UI.tab === 'study') tbMountStudy(book);
  }
};

function tbLatestJob(book) {
  return STATE.bookjobs.filter(j => j.bookId === book.id).sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

function tbRenderOverview(book, cache) {
  const s = book.stats || {};
  const lessons = TB.lessons(book);
  const job = tbLatestJob(book);
  const pagePct = s.pages ? Math.round((s.ocrDone || 0) / s.pages * 100) : 0;
  const entryPct = s.entries ? Math.round((s.confirmed || 0) / s.entries * 100) : 0;
  const lessonRows = lessons.map(l => {
    const es = cache.entries.filter(e => e.lessonId === l.id);
    return { l, total: es.length, confirmed: es.filter(e => e.confirmed).length };
  });
  return `
  <div class="grid g4" style="margin-bottom:16px">
    ${statCard('页面', s.pages || 0, `可信文字层 ${s.textPages || 0} 页${s.garbledPages ? ` · 不可信 ${s.garbledPages} 页` : ''} · ${s.ocrDone || 0} 已处理 · ${s.failed || 0} 失败 · ${s.pending || 0} 待识别`, { icon: 'file' })}
    ${statCard('词条', s.entries || 0, `已确认 ${s.confirmed || 0} · 人工 ${cache.entries.filter(e => e.userVerified).length} · 原图 ${cache.entries.filter(e => e.verifiedBy === 'assisted_vision').length} · 自动 ${cache.entries.filter(e => p1DeriveReviewStatus(e) === 'auto_checked').length}`, { icon: 'library' })}
    ${statCard('低置信度', s.lowConfidence || 0, '需人工核对', { icon: 'alert' })}
    ${statCard('重复词', s.duplicateWords || 0, '同书重复，已保留全部位置', { icon: 'copy' })}
  </div>
  <div class="grid" style="grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);align-items:start;margin-bottom:16px">
    <div class="card">
      <div class="card-h"><h3>导入进度</h3><span class="badge ${pagePct === 100 ? 'ok' : 'info'}">${pagePct}%</span></div>
      <div class="card-b">
        <div class="row" style="justify-content:space-between"><span class="small">页面处理</span><span class="tiny muted">${s.ocrDone || 0} / ${s.pages || 0} 页</span></div>
        <div class="progress" style="margin-top:6px"><i style="width:${pagePct}%"></i></div>
        <div class="row" style="justify-content:space-between;margin-top:14px"><span class="small">词条确认</span><span class="tiny muted">${s.confirmed || 0} / ${s.entries || 0} 条</span></div>
        <div class="progress green" style="margin-top:6px"><i style="width:${entryPct}%"></i></div>
        <div class="hr"></div>
        <div class="row wrap" style="gap:8px">
          <button class="btn primary" data-tb-go="pages">${icon('file')} 页面与识别</button>
          <button class="btn" data-tb-go="proofread">${icon('clipboard')} 校对词条</button>
          <button class="btn" data-tb-import-csv="${book.id}">${icon('upload')} 导入 CSV</button>
          <button class="btn" data-tb-export="${book.id}">${icon('download')} 导出词库</button>
        </div>
        <div class="hint" style="margin-top:9px">页面 OCR 成功率不等于词条准确率。请以校对后的“已确认词条”和低置信度数量判断可用性。</div>
      </div>
    </div>
    <div class="card">
      <div class="card-h"><h3>当前识别任务</h3>${job ? `<span class="badge ${job.status === 'running' ? 'info' : job.status === 'paused' ? 'warn' : job.status === 'done' ? 'ok' : 'bad'}">${job.status === 'running' ? '运行中' : job.status === 'paused' ? '已暂停' : job.status === 'done' ? '已完成' : '未完成'}</span>` : '<span class="badge muted">无</span>'}</div>
      <div class="card-b">
        ${job ? `<div class="small">${esc(TB_PROVIDER_LABEL[job.provider] || job.provider)} · ${job.processed}/${job.total} 页 · 成功 ${job.success} · 失败 ${job.failed}</div>
          <div class="progress ${job.failed ? 'amber' : ''}" style="margin-top:8px"><i style="width:${tbJobProgress(job)}%"></i></div>
          <div class="row wrap" style="margin-top:10px">
            ${job.status === 'running' ? `<button class="btn sm" data-tb-pause="${book.id}">${icon('pause') || icon('clock')} 暂停</button>` : ''}
            ${job.status === 'paused' ? `<button class="btn sm primary" data-tb-resume="${book.id}">${icon('play')} 继续</button>` : ''}
            ${job.failed ? `<button class="btn sm" data-tb-retry="${book.id}">${icon('refresh')} 重试失败页</button>` : ''}
            <button class="btn sm ghost" data-tb-go="pages">查看页面</button>
          </div>
          ${job.errors?.length ? `<div class="tiny" style="color:var(--red);margin-top:7px">最近错误：${esc(job.errors[job.errors.length - 1].message)}</div>` : ''}`
          : `<div class="small muted">尚未开始 OCR。文字型 PDF 已在导入时提取；图片型 PDF 需要选择识别方式。</div><button class="btn sm soft" data-tb-go="pages" style="margin-top:10px">去识别页面</button>`}
      </div>
    </div>
  </div>
  <div class="grid" style="grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);align-items:start">
    <div class="card">
      <div class="card-h"><h3>Lesson 识别情况</h3><span class="small muted">${lessons.length} 个 Lesson${book.lessonStatus === 'unassigned' ? ' · 课程待分配' : ''}</span></div>
      ${book.lessonStatus === 'unassigned' ? `<div class="card-b" style="border-bottom:1px solid var(--line)">
        <div class="row" style="gap:8px;align-items:flex-start"><span class="badge warn">待确认</span>
          <div style="flex:1;min-width:0"><div class="small">课程边界待分配</div><div class="tiny muted">未在目录页或正文中识别到可信的 Lesson 标题，词条暂不归属任何课程。系统不会按页数虚构课程名称，请在目录结构中人工指定每个课程的起止页。</div></div>
          <button class="btn sm" data-tb-go="toc">去指定</button></div>
      </div>` : ''}
      ${lessonRows.length ? `<div class="table-wrap" style="border:0"><table class="table"><thead><tr><th>Lesson</th><th>页码范围</th><th class="num">词条</th><th class="num">已确认</th><th></th></tr></thead><tbody>
        ${lessonRows.map(r => `<tr><td><b>${esc(r.l.title)}</b></td><td class="small muted">${r.l.startPage ? `P${r.l.startPage}${r.l.endPage ? '–P' + r.l.endPage : ''}` : '未设置'}</td><td class="num">${r.total}</td><td class="num">${r.confirmed}</td><td style="text-align:right"><button class="btn sm ghost" data-tb-lesson-study="${r.l.id}">听写</button></td></tr>`).join('')}
      </tbody></table></div>` : `<div class="empty" style="padding:28px">${icon('layers')}<div class="empty-title">还没有目录与 Lesson</div><div class="small">可在“目录结构”中从文字层解析，或手动添加。</div><button class="btn sm" data-tb-go="toc" style="margin-top:10px">编辑目录</button></div>`}
    </div>
    <div class="stack">
      <div class="card">
        <div class="card-h"><h3>原始文件</h3></div>
        <div class="card-b">
          ${(book.files || []).length ? `<div class="stack" style="gap:8px">${book.files.map(f => `<div class="row" style="gap:8px"><span style="color:var(--accent)">${icon('file')}</span><div style="flex:1;min-width:0"><div class="small" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)}</div><div class="tiny muted">${(f.size / 1048576).toFixed(1)} MB</div></div><button class="btn sm ghost" data-tb-delfile="${f.id}" title="删除原始 PDF">${icon('trash')}</button></div>`).join('')}</div>` : `<div class="small muted">没有保存原始 PDF（可能通过 CSV/JSON 创建）。</div>`}
          <button class="btn sm" data-tb-pdf="${book.id}" style="margin-top:10px">${icon('plus')} 追加 PDF</button>
          <div class="hint" style="margin-top:6px">删除原始 PDF 不会删除已导入的页面与词条。</div>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><h3>维护</h3></div>
        <div class="card-b stack" style="gap:8px">
          <button class="btn" data-tb-edit="${book.id}">${icon('edit')} 编辑教材信息</button>
          <button class="btn" data-tb-export="${book.id}">${icon('download')} 导出 CSV / JSON</button>
          <button class="btn danger" data-tb-clear-results="${book.id}">${icon('trash')} 清除识别结果</button>
          <button class="btn danger" data-tb-delete="${book.id}">${icon('trash')} 删除教材</button>
        </div>
      </div>
    </div>
  </div>`;
}

function tbMountOverview(book) {
  $$('[data-tb-go]').forEach(b => b.addEventListener('click', () => tbGo(book.id, b.dataset.tbGo)));
  $$('[data-tb-import-csv]').forEach(b => b.addEventListener('click', () => tbPickEntriesFile(book)));
  $$('[data-tb-export]').forEach(b => b.addEventListener('click', () => tbOpenExport(book)));
  $$('[data-tb-pause]').forEach(b => b.addEventListener('click', async () => { const j = tbLatestJob(book); if (j) { tbPauseJob(j); toast('已请求暂停，当前页完成后停止', 'info'); renderRoute(); } }));
  $$('[data-tb-resume]').forEach(b => b.addEventListener('click', async () => { const j = tbLatestJob(book); if (!j) return; try { await tbResumeJob(j); toast('任务已继续', 'ok'); } catch (e) { toast(e.message, 'bad'); } renderRoute(); }));
  $$('[data-tb-retry]').forEach(b => b.addEventListener('click', async () => { const j = tbLatestJob(book); try { await tbRetryFailed(book, j?.provider || SETTINGS.ocrProvider, j?.batchSize || 5); } catch (e) { toast(e.message, 'warn'); } renderRoute(); }));
  $$('[data-tb-delfile]').forEach(b => b.addEventListener('click', async () => {
    if (!await confirmDialog('删除原始 PDF 文件？页面图片与已提取词条会保留。', { danger: true, okText: '删除原文件' })) return;
    await TB.deleteFile(b.dataset.tbDelfile);
    book.files = (book.files || []).filter(f => f.id !== b.dataset.tbDelfile);
    await TB.saveBook(book); toast('原始 PDF 已删除', 'ok'); renderRoute();
  }));
  $$('[data-tb-clear-results]').forEach(b => b.addEventListener('click', async () => { await tbClearResults(book); }));
  $$('[data-tb-delete]').forEach(b => b.addEventListener('click', async () => { await tbDeleteBook(book); }));
  $$('[data-tb-lesson-study]').forEach(b => b.addEventListener('click', () => tbStartLessonStudy(book, b.dataset.tbLessonStudy)));
}

async function tbClearResults(book) {
  if (!await confirmDialog('清除全部页面、页面图片、词条与识别任务？教材信息与目录会保留，已合并到全局词库的单词会保留但移除本教材来源。', { danger: true, okText: '清除识别结果' })) return;
  const { pages, entries } = await TB.loadBookData(book.id, true);
  for (const e of entries) if (e.masterWordId) await TB.removeSource(e.masterWordId, e.id);
  for (const p of pages) { await DB.del('bookimages', p.id); await DB.del('bookpages', p.id); }
  for (const e of entries) await DB.del('bookentries', e.id);
  const jobs = await DB.byIndex('bookjobs', 'bookId', book.id);
  for (const j of jobs) { await DB.del('bookjobs', j.id); STATE.bookjobs = STATE.bookjobs.filter(x => x.id !== j.id); }
  TB.invalidate(book.id); book.pageCount = 0; book.cover = ''; book.stats = { pages: 0, textPages: 0, ocrDone: 0, failed: 0, pending: 0, entries: 0, confirmed: 0, pendingEntries: 0, lowConfidence: 0, duplicateWords: 0 };
  await TB.saveBook(book); toast('识别结果已清除', 'ok'); renderRoute();
}

/* ---------------- TOC ---------------- */
function tbRenderToc(book, cache) {
  const tree = TB.tocTree(book);
  const lessonCount = TB.lessons(book).length;
  const row = (t, isPart) => {
    const es = cache.entries.filter(e => e.lessonId === t.id);
    return `<div class="row" style="gap:10px;padding:9px 10px;border-bottom:1px solid var(--border);${isPart ? 'background:var(--surface-2);' : ''}">
      <span class="badge ${isPart ? 'purple' : 'info'}">${isPart ? 'Part' : 'Lesson'}</span>
      <div style="flex:1;min-width:0"><b style="font-size:13px">${esc(t.title)}</b><div class="tiny muted">${t.startPage ? `PDF P${t.startPage}${t.endPage ? '–P' + t.endPage : ''}` : '未设置页码'}${isPart ? '' : ` · ${es.length} 词条 / ${es.filter(e => e.confirmed).length} 已确认`}</div></div>
      <button class="btn sm ghost" data-toc-up="${t.id}" ${t.order <= 1 ? 'disabled' : ''}>↑</button>
      <button class="btn sm ghost" data-toc-edit="${t.id}">${icon('edit')}</button>
      <button class="btn sm ghost" data-toc-del="${t.id}">${icon('trash')}</button>
    </div>`;
  };
  return `
  <div class="card" style="margin-bottom:16px">
    <div class="card-h"><h3>目录结构</h3><span class="small muted">${tree.parts.length} 个 Part · ${lessonCount} 个 Lesson</span></div>
    <div class="card-b">
      <div class="row wrap" style="gap:8px;margin-bottom:12px">
        <button class="btn primary" data-toc-add="part">${icon('plus')} 添加 Part</button>
        <button class="btn" data-toc-add="lesson">${icon('plus')} 添加 Lesson</button>
        <button class="btn" data-toc-parse>${icon('sparkles')} 从文字层解析目录</button>
        <button class="btn" data-toc-remap>${icon('refresh')} 按页码重新归属词条</button>
      </div>
      <div class="explain" style="margin-bottom:12px">目录解析以你上传版本的目录页和正文标题为准，不预设课程数量。修改 Lesson 页码后，点击“按页码重新归属词条”；不点击时，现有词条归属不会被破坏。</div>
      ${tree.parts.length || tree.orphans.length ? `<div class="table-wrap" style="border:1px solid var(--border);border-radius:10px;overflow:hidden">
        ${tree.parts.map(p => `<div>${row(p, true)}${p.lessons.map(l => `<div style="padding-left:24px">${row(l, false)}</div>`).join('')}</div>`).join('')}
        ${tree.orphans.length ? `<div style="padding:8px 10px;background:var(--surface-2)"><div class="tiny muted">未归入 Part 的 Lesson</div>${tree.orphans.map(l => row(l, false)).join('')}</div>` : ''}
      </div>` : emptyState('还没有目录结构', '目录页有文字层时可直接解析；图片型目录页请先在“页面与识别”中 OCR，再解析。也可以手动添加。')}
    </div>
  </div>
  <div class="card"><div class="card-h"><h3>目录与词条归属规则</h3></div><div class="card-b small" style="line-height:1.8;color:var(--text-2)">
    <p>词条按 PDF 页码落入 Lesson 范围；跨页词条仍保留原页位置。目录识别错误只影响展示和筛选，不会删除词条。</p>
    <p class="muted" style="margin-bottom:0">修改 Lesson 标题后，已有词条的 lessonId 不变，显示名称可通过“重新归属”刷新。</p>
  </div></div>`;
}

function tbMountToc(book) {
  $$('[data-toc-add]').forEach(b => b.addEventListener('click', () => tbOpenTocEditor(book, null, b.dataset.tocAdd)));
  $$('[data-toc-edit]').forEach(b => b.addEventListener('click', () => tbOpenTocEditor(book, (book.toc || []).find(t => t.id === b.dataset.tocEdit))));
  $$('[data-toc-del]').forEach(b => b.addEventListener('click', async () => {
    const t = (book.toc || []).find(x => x.id === b.dataset.tocDel);
    if (!t || !await confirmDialog(`删除目录项“${t.title}”？词条不会被删除，只会失去该 Lesson 归属。`, { danger: true, okText: '删除' })) return;
    book.toc = (book.toc || []).filter(x => x.id !== t.id).map(x => x.partId === t.id ? { ...x, partId: '' } : x);
    await TB.saveBook(book); toast('目录项已删除'); renderRoute();
  }));
  $$('[data-toc-up]').forEach(b => b.addEventListener('click', async () => {
    const t = (book.toc || []).find(x => x.id === b.dataset.tocUp); if (!t) return;
    const same = (book.toc || []).filter(x => x.type === t.type).sort((a, b) => a.order - b.order);
    const i = same.findIndex(x => x.id === t.id); if (i <= 0) return;
    const prev = same[i - 1]; const tmp = t.order; t.order = prev.order; prev.order = tmp;
    await TB.saveBook(book); renderRoute();
  }));
  $$('[data-toc-parse]').forEach(b => b.addEventListener('click', async () => {
    const pages = await TB.pages(book.id);
    if (!pages.some(p => p.hasText)) { toast('目录页没有文字层，请先对目录页做 OCR', 'warn', 4000); return; }
    const r = tbParseToc(book, pages);
    if (!r.toc.length) { toast('没有解析到 Part / Lesson，请检查目录页文字或手动添加', 'warn'); return; }
    if ((book.toc || []).length && !await confirmDialog(`解析到 ${r.toc.length} 条目录项。覆盖现有目录结构？词条不会被删除。`, { danger: true, okText: '覆盖目录' })) return;
    book.toc = r.toc; await TB.saveBook(book);
    await TB.assignEntriesToLessons(book); await TB.recount(book);
    const missingPages = r.toc.filter(t => t.startPage == null).length;
    const offsetMsg = r.offsets != null ? `；印刷页码偏移 ${r.offsets >= 0 ? '+' : ''}${r.offsets} 页` : '';
    toast(`已解析 ${r.toc.length} 条目录项${offsetMsg}${missingPages ? `；${missingPages} 条未识别到页码，请手动补充` : ''}`, offsetMsg ? 'ok' : 'warn', 5200);
    renderRoute();
  }));
  $$('[data-toc-remap]').forEach(b => b.addEventListener('click', async () => {
    const n = await TB.assignEntriesToLessons(book); await TB.recount(book);
    toast(`已按页码重新归属 ${n} 个词条`, 'ok'); renderRoute();
  }));
}

function tbOpenTocEditor(book, toc, type = 'lesson') {
  const t = toc || { id: TB.newId('toc'), type, title: type === 'part' ? '' : '', number: '', startPage: '', endPage: '', partId: '', order: TB.nextTocOrder(book) };
  const isNew = !toc;
  const parts = TB.parts(book);
  const host = openModal({
    title: isNew ? (type === 'part' ? '添加 Part' : '添加 Lesson') : '编辑目录项',
    body: `<div class="form-grid">
      <div class="field full"><label>标题 *</label><input class="input" id="toc-title" value="${esc(t.title)}" placeholder="${type === 'part' ? '例如：Part I 基础词汇' : '例如：Lesson 1 核心动词'}"></div>
      <div class="field"><label>编号</label><input class="input" id="toc-number" value="${esc(t.number || '')}"></div>
      ${type === 'lesson' ? `<div class="field"><label>所属 Part</label><select class="select" id="toc-part"><option value="">不归属 Part</option>${parts.map(p => `<option value="${p.id}" ${t.partId === p.id ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}</select></div>` : ''}
      <div class="field"><label>起始 PDF 页</label><input class="input" type="number" min="1" id="toc-start" value="${esc(t.startPage || '')}"></div>
      <div class="field"><label>结束 PDF 页</label><input class="input" type="number" min="1" id="toc-end" value="${esc(t.endPage || '')}"></div>
    </div>
    <div class="hint" style="margin-top:8px">页码指上传 PDF 的页序号，不是书上印刷页码。保存后可点击“按页码重新归属词条”。</div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="toc-save">保存</button>`
  });
  $('#toc-save', host).addEventListener('click', async () => {
    const title = $('#toc-title', host).value.trim();
    if (!title) { toast('标题不能为空', 'warn'); return; }
    const item = {
      ...t, title, number: $('#toc-number', host).value.trim(),
      startPage: +$('#toc-start', host).value || null,
      endPage: +$('#toc-end', host).value || null
    };
    if (type === 'lesson') item.partId = $('#toc-part', host).value;
    book.toc = book.toc || [];
    const i = book.toc.findIndex(x => x.id === item.id);
    if (i >= 0) book.toc[i] = item; else book.toc.push(item);
    await TB.saveBook(book); closeModal(); toast('目录项已保存', 'ok'); renderRoute();
  });
}

/* ---------------- Pages ---------------- */
function tbRenderPages(book, cache) {
  const pages = cache.pages;
  const job = tbLatestJob(book);
  const selected = TB_UI.selectedPages;
  const counts = {
    pending: pages.filter(p => !p.ocrStatus || p.ocrStatus === 'pending' || p.ocrStatus === 'processing').length,
    failed: pages.filter(p => p.ocrStatus === 'failed').length,
    text: pages.filter(p => p.hasText).length,
    done: pages.filter(p => p.ocrStatus === 'done').length
  };
  return `
  <div class="card" style="margin-bottom:14px">
    <div class="card-h"><h3>页面与识别</h3><span class="small muted">${pages.length} 页 · 文字层 ${counts.text} · 已识别 ${counts.done} · 待识别 ${counts.pending} · 失败 ${counts.failed}</span></div>
    <div class="card-b">
      <div class="row wrap" style="gap:8px">
        <button class="btn sm" data-tb-sel="pending">选择待识别</button>
        <button class="btn sm" data-tb-sel="failed">选择失败页</button>
        <button class="btn sm ghost" data-tb-sel="none">清空选择</button>
        <span class="spacer"></span>
        <select class="select sm" id="tb-provider" style="width:auto">
          <option value="gemini" ${SETTINGS.ocrProvider === 'gemini' ? 'selected' : ''}>Gemini 视觉</option>
          <option value="siliconflow" ${SETTINGS.ocrProvider === 'siliconflow' ? 'selected' : ''}>硅基流动${SETTINGS.siliconflowModel ? ' · ' + esc(SETTINGS.siliconflowModel.split('/').pop()) : ''}</option>
          <option value="paddle" ${SETTINGS.ocrProvider === 'paddle' ? 'selected' : ''}>本地 PaddleOCR</option>
          <option value="space" ${SETTINGS.ocrProvider === 'space' ? 'selected' : ''}>OCR.space</option>
        </select>
        <select class="select sm" id="tb-batch" style="width:auto">${[1, 5, 10, 15, 20].map(n => `<option value="${n}" ${n === 5 ? 'selected' : ''}>每批 ${n} 页</option>`).join('')}</select>
        <button class="btn sm primary" data-tb-ocr-selected>${icon('sparkles')} 识别所选</button>
      </div>
      ${SETTINGS.ocrProvider === 'siliconflow' && !SETTINGS.siliconflowModel ? `<div class="hint" style="margin-top:8px">已把硅基流动设为默认引擎，但还没选视觉模型。请先到 <a href="#/ocr">OCR 工作台</a> 拉取模型列表或手填模型名；未选模型会直接报错，不会自动回退到别的引擎。</div>` : ''}
      <div class="row wrap" style="gap:8px;margin-top:9px">
        ${job ? `<span class="badge ${job.status === 'running' ? 'info' : job.status === 'paused' ? 'warn' : job.status === 'done' ? 'ok' : 'bad'}">${job.status === 'running' ? '任务运行中' : job.status === 'paused' ? '任务已暂停' : job.status === 'done' ? '任务完成' : '任务未完成'}</span>
          <span class="small muted" id="tb-job-text">${job.currentBatch ? `第 ${job.currentBatch}/${Math.ceil(job.total / (job.batchSize || 5))} 批 · ` : ''}${job.processed} / ${job.total} 页 · 成功 ${job.success} · 失败 ${job.failed}</span>
          <div class="progress slim" style="flex:1;min-width:120px"><i id="tb-job-bar" style="width:${tbJobProgress(job)}%"></i></div>
          ${job.status === 'running' ? `<button class="btn sm" data-tb-pause>暂停</button>` : job.status === 'paused' ? `<button class="btn sm primary" data-tb-resume>继续</button>` : ''}
          ${job.failed ? `<button class="btn sm" data-tb-retry>重试失败页</button>` : ''}`
          : `<span class="small muted">选择页面后开始识别。文字型页面导入时已自动提取，可按需强制重新 OCR。</span>`}
      ${job && job.callMessage ? `<div class="small" style="margin-top:6px"><span class="badge info">实时调用状态</span> ${esc(job.callMessage)}</div>` : ''}
      ${job && job.crossPage && (job.crossPage.merged || job.crossPage.pending) ? `<div class="tiny muted" style="margin-top:4px">跨页词条：自动合并 ${job.crossPage.merged} 个 · 待人工确认 ${job.crossPage.pending} 个</div>` : ''}
      <div class="tiny muted" style="margin-top:4px">批大小用于进度与检查点边界；页面逐页调用，失败页可单独重试。</div>
      </div>
      <div class="row wrap" style="gap:8px;margin-top:9px">
        <span class="small muted">已选 <b id="tb-sel-count">${selected.size}</b> 页</span>
        <button class="btn sm ghost" data-tb-delete-pages>${icon('trash')} 删除所选页面</button>
        <button class="btn sm ghost" data-tb-force>${icon('refresh')} 强制重新识别所选</button>
        <span class="spacer"></span>
        <button class="btn sm ghost" data-tb-parse-toc>${icon('layers')} 从目录页解析目录</button>
        <a class="btn sm ghost" href="#/settings">${icon('settings')} OCR 设置</a>
      </div>
    </div>
  </div>
  ${pages.length ? `<div class="grid tb-page-grid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">
    ${pages.map(p => { const [cls, label] = tbPageStatus(p); return `<div class="card card-hover" style="overflow:hidden;${selected.has(p.pageNo) ? 'outline:2px solid var(--accent)' : ''}">
      <div style="position:relative;cursor:pointer" data-tb-page-view="${p.pageNo}">
        <img src="${safeImg(p.thumb || '')}" alt="第 ${p.pageNo} 页" style="width:100%;height:150px;object-fit:contain;background:var(--surface-3)">
        <label class="check" style="position:absolute;top:6px;left:6px;background:rgba(255,255,255,.9);border-radius:5px;padding:2px 5px"><input type="checkbox" data-tb-page-check="${p.pageNo}" ${selected.has(p.pageNo) ? 'checked' : ''}></label>
        <span class="badge ${cls}" style="position:absolute;top:6px;right:6px">${label}</span>
      </div>
      <div style="padding:9px 10px">
        <div class="row"><b style="flex:1;font-size:12.5px">PDF P${p.pageNo}${p.printedPage ? ` · 书页 ${p.printedPage}` : ''}</b><span class="tiny muted">${p.entriesCount || 0} 词</span></div>
        <div class="row" style="margin-top:6px"><button class="btn sm ghost" data-tb-page-view="${p.pageNo}">查看</button><span class="spacer"></span><button class="btn sm ghost" data-tb-page-ocr="${p.pageNo}" title="单页桥接/手动">${icon('edit')}</button></div>
      </div>
    </div>`; }).join('')}
  </div>` : emptyState('还没有页面', '上传扫描版 PDF 后，这里会显示页面缩略图、文字层状态和识别进度。', `<button class="btn" data-tb-pdf="${book.id}">${icon('upload')} 导入 PDF</button>`)}`;
}

function tbMountPages(book) {
  const cache = TB_CACHE[book.id];
  $$('[data-tb-page-check]').forEach(cb => cb.addEventListener('change', () => {
    const n = +cb.dataset.tbPageCheck;
    if (cb.checked) TB_UI.selectedPages.add(n); else TB_UI.selectedPages.delete(n);
    const el = $('#tb-sel-count'); if (el) el.textContent = TB_UI.selectedPages.size;
  }));
  $$('[data-tb-sel]').forEach(b => b.addEventListener('click', () => {
    const mode = b.dataset.tbSel;
    TB_UI.selectedPages.clear();
    if (mode === 'pending') cache.pages.filter(p => !p.ocrStatus || p.ocrStatus === 'pending' || p.ocrStatus === 'failed').forEach(p => TB_UI.selectedPages.add(p.pageNo));
    if (mode === 'failed') cache.pages.filter(p => p.ocrStatus === 'failed').forEach(p => TB_UI.selectedPages.add(p.pageNo));
    renderRoute();
  }));
  $$('[data-tb-page-view]').forEach(b => b.addEventListener('click', (e) => { if (e.target.closest('input')) return; tbOpenPage(book, +b.dataset.tbPageView); }));
  $$('[data-tb-page-ocr]').forEach(b => b.addEventListener('click', () => tbOpenPageOcr(book, +b.dataset.tbPageOcr)));
  $('[data-tb-ocr-selected]')?.addEventListener('click', () => tbStartSelectedOcr(book, false));
  $('[data-tb-force]')?.addEventListener('click', () => tbStartSelectedOcr(book, true));
  $('[data-tb-delete-pages]')?.addEventListener('click', () => tbDeleteSelectedPages(book));
  $('[data-tb-pause]')?.addEventListener('click', () => { const j = tbLatestJob(book); if (j) { tbPauseJob(j); toast('已请求暂停', 'info'); renderRoute(); } });
  $('[data-tb-resume]')?.addEventListener('click', async () => { const j = tbLatestJob(book); if (j) { try { await tbResumeJob(j); toast('任务已继续', 'ok'); } catch (e) { toast(e.message, 'bad'); } renderRoute(); } });
  $('[data-tb-retry]')?.addEventListener('click', async () => { const j = tbLatestJob(book); try { await tbRetryFailed(book, j?.provider || SETTINGS.ocrProvider, j?.batchSize || 5); } catch (e) { toast(e.message, 'warn'); } renderRoute(); });
  $('[data-tb-parse-toc]')?.addEventListener('click', async () => {
    const r = tbParseToc(book, cache.pages);
    if (!r.toc.length) { toast('没有解析到目录；图片型目录页请先 OCR', 'warn'); return; }
    if (!await confirmDialog(`解析到 ${r.toc.length} 条目录项，覆盖现有目录？`, { okText: '覆盖' })) return;
    book.toc = r.toc; await TB.saveBook(book); await TB.assignEntriesToLessons(book); await TB.recount(book); toast('目录已更新', 'ok'); renderRoute();
  });
}

async function tbStartSelectedOcr(book, force) {
  const pages = [...TB_UI.selectedPages];
  if (!pages.length) { toast('先选择页面', 'warn'); return; }
  if (TB_RUNTIME.busy) { toast('已有识别任务正在运行', 'warn'); return; }
  const provider = $('#tb-provider')?.value || 'gemini';
  const batchSize = +$('#tb-batch')?.value || 5;
  if (provider === 'gemini' && !KeyStore.get('gemini')) { toast('Gemini 未配置 API Key，请先到 OCR 设置填写', 'warn', 4000); return; }
  if (provider === 'space' && !KeyStore.get('ocrspace')) { toast('OCR.space 未配置 API Key', 'warn', 4000); return; }
  if (provider === 'paddle' && !SETTINGS.paddleUrl) { toast('未配置本地 PaddleOCR 地址', 'warn', 4000); return; }
  if ((provider === 'gemini' || provider === 'space') && !SETTINGS.allowCloudUpload) { toast('当前设置为仅本地处理，已阻止云端上传。可改用 PaddleOCR 或手动桥接。', 'warn', 4500); return; }
  if ((provider === 'gemini' || provider === 'space') && SETTINGS.allowCloudUpload) {
    const name = provider === 'gemini' ? 'Google Gemini' : 'OCR.space';
    if (!await confirmDialog(`接下来会把 ${pages.length} 页教材图片分批发送到 ${name}。页面可能包含教材原文，请确认你拥有个人使用权。`, { okText: '同意并开始', title: '确认云端识别' })) return;
  }
  if (force) {
    const cache = TB_CACHE[book.id] || await TB.loadBookData(book.id);
    const confirmed = (cache.entries || []).filter(e => pages.includes(e.pageNo) && e.confirmed).length;
    if (confirmed && !await confirmDialog(`强制重新识别会删除所选页面中已确认的 ${confirmed} 个词条，并生成新的待确认词条。其他教材来源与全局主档不受影响。继续？`, { danger: true, okText: '重新识别' })) return;
  }
  try {
    await tbStartJob(book, pages, { provider, batchSize, force });
    toast('识别任务已开始，可暂停；每页完成后写入 IndexedDB', 'ok', 4000);
    renderRoute();
  } catch (e) { toast(e.message, 'bad', 5000); }
}

async function tbDeleteSelectedPages(book) {
  const list = [...TB_UI.selectedPages];
  if (!list.length) { toast('先选择页面', 'warn'); return; }
  if (!await confirmDialog(`删除 ${list.length} 页及其词条？原始 PDF 不受影响。`, { danger: true, okText: '删除页面' })) return;
  const cache = TB_CACHE[book.id];
  for (const n of list) { const p = cache.pages.find(x => x.pageNo === n); if (p) await TB.deletePage(book.id, p); }
  TB_UI.selectedPages.clear(); await TB.recount(book); toast('页面已删除', 'ok'); renderRoute();
}

async function tbOpenPage(book, pageNo) {
  const page = (await TB.pages(book.id)).find(p => p.pageNo === pageNo); if (!page) return;
  const entries = (await TB.entries(book.id)).filter(e => e.pageNo === pageNo);
  const image = await TB.pageImage(page.id);
  /* 识别结果必须先给人话摘要，再把原始 JSON 收进折叠区。
   * 直接把 ocrRaw 摊开显示，用户只会看到「一串代码」，无法判断识别是否正常。 */
  const ptLabel = TB_PAGE_TYPE_LABEL[page.pageType] || (page.pageType || '未判定');
  const frags = Array.isArray(page.continuationFragments) ? page.continuationFragments : [];
  const meta = page.siliconflowMeta || page.geminiMeta || null;
  const metaTokens = meta && meta.usage ? (meta.usage.total_tokens || meta.usage.totalTokenCount || meta.usage.totalTokens || '') : '';
  const rawText = page.ocrRaw || page.text || '';
  const rawIsJson = /^\s*[{[]/.test(rawText);
  const notVocab = !!page.pageType && page.pageType !== 'vocabulary_lesson';
  /* 模型可能违反规则、在非词汇页也返回 entries；解析器会丢弃它们。
   * 这种情况必须说清楚，否则用户会以为「模型什么都没识别出来」。 */
  let rawEntryHint = '';
  if (notVocab && rawText) {
    try {
      const j = JSON.parse(rawText);
      const list = Array.isArray(j.pages) ? j.pages : [j];
      const pg = list.find(x => x && +x.pageNumber === +pageNo) || list[0] || {};
      const n = Array.isArray(pg.entries) ? pg.entries.length : 0;
      if (n) rawEntryHint = `模型实际返回了 ${n} 个词条，但页面类型是「${esc(ptLabel)}」，按提示词规则没有写入词库；原始 JSON 仍完整保留在下方。`;
    } catch (e) { }
  }
  const summaryHtml = `
    <div class="section-title">识别结果</div>
    <div style="background:var(--surface-2);padding:10px;border-radius:8px">
      <div class="row wrap" style="gap:6px;margin-bottom:6px">
        <span class="badge ${notVocab ? 'info' : 'ok'}">${esc(ptLabel)}</span>
        <span class="badge ${entries.length ? 'ok' : 'muted'}">${entries.length} 个词条</span>
        ${frags.length ? `<span class="badge warn">${frags.length} 段续接/未分配片段</span>` : ''}
        ${meta ? `<span class="tiny muted">${esc(meta.model || TB_PROVIDER_LABEL[meta.engine] || '')} · ${Math.round((meta.elapsedMs || 0) / 1000)}s${metaTokens ? ' · ' + Number(metaTokens).toLocaleString() + ' tokens' : ''}</span>` : ''}
      </div>
      ${notVocab ? `<div class="hint">这一页被判为「${esc(ptLabel)}」。按提示词规则，只有「词汇正文页」才生成词条，所以 0 词条是<b>预期行为</b>，不是识别失败。${rawEntryHint ? '<br>' + rawEntryHint : ''}<br>若你确实想把本页示例词入库，可用左下「单页识别/桥接 → 手动逐行录入」，或在「词条校对」里手动新增。</div>` : ''}
      ${rawIsJson
        ? `<details style="margin-top:6px"><summary class="small muted" style="cursor:pointer">原始模型返回（JSON，${rawText.length.toLocaleString()} 字符）— 供核对，不建议直接阅读</summary><pre class="mono tiny" style="max-height:220px;overflow:auto;white-space:pre-wrap;background:var(--surface);padding:9px;border-radius:8px;margin-top:6px">${esc(rawText.slice(0, 5000))}</pre></details>`
        : `<div class="section-title" style="margin-top:8px">识别文本</div><pre class="mono tiny" style="max-height:220px;overflow:auto;white-space:pre-wrap;background:var(--surface);padding:9px;border-radius:8px">${esc(rawText ? rawText.slice(0, 5000) : '（无文字层）')}</pre>`}
    </div>`;
  const host = openModal({
    title: `PDF 第 ${pageNo} 页${page.printedPage ? ' · 书页 ' + page.printedPage : ''}`,
    wide: true,
    body: `<div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start">
      <div><div class="img-viewer" style="max-height:66vh;overflow:auto"><img src="${safeImg(image)}" alt="" style="max-height:66vh;object-fit:contain"></div>
        <div class="row wrap" style="margin-top:9px;gap:6px"><button class="btn sm" data-pg-rot>${icon('refresh')} 旋转 90°</button><button class="btn sm" data-pg-ocr>${icon('sparkles')} 单页识别/桥接</button><button class="btn sm ghost" data-pg-del>删除本页</button></div></div>
      <div><div class="row" style="margin-bottom:8px"><span class="badge ${tbPageStatus(page)[0]}">${tbPageStatus(page)[1]}</span><span class="badge">${entries.length} 个词条</span>${page.error ? `<span class="badge bad">${esc(page.error.slice(0, 40))}</span>` : ''}</div>
        ${summaryHtml}
        <div class="section-title" style="margin-top:12px">本页词条</div>
        <div style="max-height:240px;overflow:auto">${entries.length ? entries.map(e => `<div class="row" style="padding:5px 0;border-bottom:1px solid var(--border)"><b class="en" style="font-size:12.5px;flex:1">${esc(e.word)}</b><span class="tiny muted">${esc(e.pos || '')}</span><span class="tiny" style="margin-left:8px">${esc((e.meaning || '').slice(0, 36))}</span></div>`).join('') : '<div class="small muted">尚未提取词条。</div>'}</div>
      </div>
    </div>`,
    footer: `<button class="btn" data-modal-close>关闭</button><button class="btn primary" data-pg-proof>去校对</button>`
  });
  $('[data-pg-rot]', host).addEventListener('click', async () => {
    const out = await IMG.rotate(image, 90); await TB.pageImage(page.id, out);
    page.thumb = await IMG.thumbnail(out); page.ocrStatus = page.hasText ? 'text' : 'pending';
    page.error = '图片已旋转，建议重新识别'; page.updatedAt = Date.now();
    await TB.savePage(page); closeModal(); toast('图片已旋转', 'ok'); renderRoute();
  });
  $('[data-pg-ocr]', host).addEventListener('click', () => { closeModal(); tbOpenPageOcr(book, pageNo); });
  $('[data-pg-del]', host).addEventListener('click', async () => { if (await confirmDialog('删除本页及其词条？', { danger: true, okText: '删除' })) { closeModal(); await TB.deletePage(book.id, page); await TB.recount(book); renderRoute(); } });
  $('[data-pg-proof]', host).addEventListener('click', () => { closeModal(); TB_UI.proof.page = 1; tbGo(book.id, 'proofread'); });
}

async function tbOpenPageOcr(book, pageNo) {
  const page = (await TB.pages(book.id)).find(p => p.pageNo === pageNo); if (!page) return;
  const image = await TB.pageImage(page.id);
  const host = openModal({
    title: `单页识别 · PDF P${pageNo}`,
    wide: true,
    body: `<div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start">
      <div><div class="img-viewer" style="max-height:56vh;overflow:auto"><img src="${safeImg(image)}" style="max-height:56vh"></div><div class="hint" style="margin-top:6px">桥接不会自动读取外部网页，只能复制粘贴。</div></div>
      <div>
        <div class="row wrap" style="gap:6px;margin-bottom:8px"><button class="btn sm" data-po-ai>${icon('external')} 打开 AI Studio</button><button class="btn sm" data-po-copy>${icon('copy')} 复制提示词</button></div>
        <details open><summary class="small">外部识别提示词</summary><textarea class="textarea mono" id="po-prompt" style="min-height:130px;font-size:10.5px" readonly>${esc(tbOcrPrompt())}</textarea></details>
        <div class="field" style="margin-top:10px"><label>粘贴 JSON 结果</label><textarea class="textarea mono" id="po-json" style="min-height:120px;font-size:11px" placeholder='{"pageNumber":1,"entries":[{"word":"abandon","phonetic":"/.../","pos":"v.","meaning":"放弃"}]}'></textarea></div>
        <div class="row" style="margin-top:8px"><button class="btn primary" data-po-parse>${icon('check')} 解析并保存本页</button><button class="btn" data-po-manual>${icon('edit')} 手动逐行录入</button></div>
        <div id="po-msg" class="small" style="margin-top:8px"></div>
      </div>
    </div>`,
    footer: `<button class="btn" data-modal-close>关闭</button>`
  });
  $('[data-po-ai]', host).addEventListener('click', () => window.open('https://aistudio.google.com/prompts/new_chat', '_blank', 'noopener'));
  $('[data-po-copy]', host).addEventListener('click', () => { copyText(tbOcrPrompt()); toast('提示词已复制', 'ok'); });
  $('[data-po-parse]', host).addEventListener('click', async () => {
    const text = $('#po-json', host).value.trim();
    if (!text) { toast('先粘贴识别结果', 'warn'); return; }
    try {
      let parsed;
      try { parsed = tbParseOcrJson(text, pageNo, book); }
      catch (e) {
        const lines = text.split(/\n/).map((t, i) => ({ text: t, x: 0, y: 10000 - i * 10, cx: 0, width: 1000 }));
        const entries = tbParseEntriesFromLines(lines, { width: 1000, height: 1200 }, book);
        if (!entries.length) throw e;
        parsed = { entries, printedPage: page.printedPage, headings: [], toc: [] };
      }
      await tbSavePageEntries(book, page, parsed.entries, 'bridge', 0.8);
      page.ocrStatus = 'done'; page.ocrMethod = 'bridge'; page.ocrRaw = text.slice(0, 30000); page.entriesCount = parsed.entries.length;
      page.printedPage = parsed.printedPage || page.printedPage; page.error = ''; page.updatedAt = Date.now();
      if ((parsed.toc || []).length && !(book.toc || []).length) {
        book.toc = tbTocFromAi(book, parsed.toc, page);
        await TB.saveBook(book);
      }
      await TB.savePage(page); await tbRenumberEntries(book); await TB.recount(book);
      $('#po-msg', host).innerHTML = `<span style="color:var(--green)">已保存 ${parsed.entries.length} 个词条。</span>`;
      toast('本页识别结果已保存', 'ok'); renderRoute();
    } catch (e) { $('#po-msg', host).innerHTML = `<span style="color:var(--red)">${esc(e.message)}</span>`; }
  });
  $('[data-po-manual]', host).addEventListener('click', () => { closeModal(); tbManualPageEntries(book, page); });
}

function tbManualPageEntries(book, page) {
  const host = openModal({
    title: `手动录入 · PDF P${page.pageNo}`,
    wide: true,
    body: `<div class="field"><label>每行一个词条：单词 | 音标 | 词性 | 中文释义</label><textarea class="textarea mono" id="pm-text" style="min-height:180px" placeholder="abandon | /əˈbændən/ | v. | 放弃；抛弃"></textarea></div><div class="hint">缺少音标或词性时留空。这里的内容会标记为人工录入。</div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="pm-save">保存本页</button>`
  });
  $('#pm-save', host).addEventListener('click', async () => {
    const lines = $('#pm-text', host).value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const entries = [];
    lines.forEach(line => {
      const p = line.split(/\s*[|｜\t]\s*/);
      if (p[0]) entries.push({ word: p[0], phonetic: p[1] || '', pos: p[2] || '', meaning: p[3] || '', order: entries.length + 1, confidence: 1, needsReview: !p[3] });
    });
    if (!entries.length) { toast('没有有效行', 'warn'); return; }
    await tbSavePageEntries(book, page, entries, 'manual', 1);
    page.ocrStatus = 'done'; page.ocrMethod = 'manual'; page.entriesCount = entries.length; page.error = ''; page.updatedAt = Date.now();
    await TB.savePage(page); await tbRenumberEntries(book); await TB.recount(book); closeModal(); toast(`已保存 ${entries.length} 个词条`, 'ok'); renderRoute();
  });
}

/* ---------------- 校对 ---------------- */
function tbFilteredEntries(book, cache) {
  const f = TB_UI.proof;
  let list = cache.entries.slice();
  if (f.q) {
    const q = f.q.toLowerCase();
    list = list.filter(e => [e.word, e.phonetic, e.pos, e.meaning, e.lessonTitle].join(' ').toLowerCase().includes(q));
  }
  if (f.lesson) list = list.filter(e => e.lessonId === f.lesson);
  if (f.pageNo) list = list.filter(e => e.pageNo === +f.pageNo);
  if (f.status === 'pending') list = list.filter(e => !e.confirmed);
  if (f.status === 'low') list = list.filter(e => e.confidence < 0.8 || e.needsReview);
  if (f.status === 'confirmed') list = list.filter(e => e.confirmed);
  if (f.status === 'duplicate') {
    const counts = {}; cache.entries.forEach(e => { const k = TB.normalize(e.word); counts[k] = (counts[k] || 0) + 1; });
    list = list.filter(e => counts[TB.normalize(e.word)] > 1);
  }
  return list.sort((a, b) => (a.pageNo - b.pageNo) || (a.order - b.order));
}

function tbRenderProofread(book, cache) {
  const list = tbFilteredEntries(book, cache);
  const per = 40; const pages = Math.max(1, Math.ceil(list.length / per));
  TB_UI.proof.page = clamp(TB_UI.proof.page, 1, pages);
  const shown = list.slice((TB_UI.proof.page - 1) * per, TB_UI.proof.page * per);
  const lessons = TB.lessons(book);
  const dupSet = {}; cache.entries.forEach(e => { const k = TB.normalize(e.word); dupSet[k] = (dupSet[k] || 0) + 1; });
  const selected = TB_UI.proof.selected;
  return `
  <div class="card" style="margin-bottom:14px">
    <div class="card-h"><h3>词条校对</h3><span class="small muted">${cache.entries.length} 条 · 当前筛选 ${list.length} 条</span></div>
    <div class="card-b">
      <div class="row wrap" style="gap:8px">
        <div class="search-wrap" style="flex:1;min-width:190px">${icon('search')}<input class="input" id="proof-q" placeholder="搜索单词、释义、Lesson…" value="${esc(TB_UI.proof.q)}"></div>
        <select class="select" id="proof-lesson" style="width:auto"><option value="">全部 Lesson</option>${lessons.map(l => `<option value="${l.id}" ${TB_UI.proof.lesson === l.id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select>
        <select class="select" id="proof-status" style="width:auto">
          ${[['all', '全部状态'], ['pending', '待确认'], ['low', '低置信度'], ['confirmed', '已确认'], ['duplicate', '重复词']].map(([v, l]) => `<option value="${v}" ${TB_UI.proof.status === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
        <input class="input" id="proof-page" type="number" min="1" placeholder="页码" value="${esc(TB_UI.proof.pageNo || '')}" style="width:88px">
      </div>
      <div class="row wrap" style="gap:8px;margin-top:10px">
        <button class="btn primary" data-proof-add>${icon('plus')} 添加词条</button>
        <button class="btn" data-proof-confirm>${icon('check')} 确认所选</button>
        <button class="btn" data-proof-ai>${icon('sparkles')} AI 补充所选</button>
        <button class="btn danger" data-proof-del>${icon('trash')} 删除所选</button>
        <span class="spacer"></span>
        <span class="small muted">已选 <b>${selected.size}</b> 条</span>
        <button class="btn sm ghost" data-proof-selall>全选当前页</button>
        <button class="btn sm ghost" data-proof-clear>清空选择</button>
      </div>
      <div class="hint" style="margin-top:8px">教材原文、AI 补充与用户修改分开保存。确认词条后会合并到全局单词主档，同时保留本书的 Part、Lesson、顺序与页码。</div>
    </div>
  </div>
  <div class="table-wrap">
    <table class="table">
      <thead><tr><th style="width:32px"></th><th>顺序</th><th>单词</th><th>音标</th><th>词性</th><th>中文释义</th><th>Lesson</th><th>页面</th><th>置信度</th><th>状态</th><th></th></tr></thead>
      <tbody>${shown.map(e => {
        const [cls, label] = tbEntryStatus(e); const dup = dupSet[TB.normalize(e.word)] > 1;
        return `<tr data-proof-row="${e.id}" style="cursor:pointer">
          <td><input type="checkbox" data-proof-check="${e.id}" ${selected.has(e.id) ? 'checked' : ''}></td>
          <td class="small muted">${e.order}</td>
          <td><div class="row" style="gap:5px"><b class="en">${esc(e.word)}</b>${dup ? '<span class="badge warn">重复</span>' : ''}${e.masterWordId ? '<span class="badge ok">已入库</span>' : ''}</div>${e.userEdited ? '<div class="tiny" style="color:var(--accent-text)">已人工修改</div>' : ''}</td>
          <td class="small mono">${esc(e.phonetic || '—')}</td>
          <td class="small">${esc(e.pos || '—')}</td>
          <td class="small" style="max-width:280px">${esc(e.meaning || '—')}</td>
          <td class="small">${esc(e.lessonTitle || '未归属')}</td>
          <td class="small muted">P${e.pageNo}${e.printedPage ? ` / ${e.printedPage}` : ''}</td>
          <td><span class="conf-bar ${e.confidence < .5 ? 'low' : e.confidence < .8 ? 'mid' : ''}"><i style="width:${Math.round((e.confidence || 0) * 100)}%"></i></span><span class="tiny muted"> ${Math.round((e.confidence || 0) * 100)}%</span></td>
          <td><span class="badge ${cls}">${label}</span></td>
          <td style="text-align:right"><button class="btn sm ghost" data-proof-edit="${e.id}">${icon('edit')}</button></td>
        </tr>`;
      }).join('') || `<tr><td colspan="11">${emptyState('没有匹配的词条', '调整筛选条件，或先完成页面 OCR。')}</td></tr>`}</tbody>
    </table>
  </div>
  <div class="row" style="justify-content:space-between;margin-top:12px"><span class="small muted">第 ${TB_UI.proof.page} / ${pages} 页</span><div class="btn-row"><button class="btn sm" data-proof-prev ${TB_UI.proof.page <= 1 ? 'disabled' : ''}>上一页</button><button class="btn sm" data-proof-next ${TB_UI.proof.page >= pages ? 'disabled' : ''}>下一页</button></div></div>`;
}

function tbMountProofread(book) {
  const cache = TB_CACHE[book.id];
  const rerender = () => renderRoute();
  $('#proof-q')?.addEventListener('input', debounce(() => { TB_UI.proof.q = $('#proof-q').value; TB_UI.proof.page = 1; rerender(); setTimeout(() => { const i = $('#proof-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 220));
  $('#proof-lesson')?.addEventListener('change', e => { TB_UI.proof.lesson = e.target.value; TB_UI.proof.page = 1; rerender(); });
  $('#proof-status')?.addEventListener('change', e => { TB_UI.proof.status = e.target.value; TB_UI.proof.page = 1; rerender(); });
  $('#proof-page')?.addEventListener('change', e => { TB_UI.proof.pageNo = e.target.value; TB_UI.proof.page = 1; rerender(); });
  $$('[data-proof-check]').forEach(cb => cb.addEventListener('click', e => e.stopPropagation()));
  $$('[data-proof-check]').forEach(cb => cb.addEventListener('change', () => {
    if (cb.checked) TB_UI.proof.selected.add(cb.dataset.proofCheck); else TB_UI.proof.selected.delete(cb.dataset.proofCheck);
  }));
  $$('[data-proof-row]').forEach(tr => tr.addEventListener('click', (e) => {
    if (e.target.closest('button,input')) return;
    const entry = cache.entries.find(x => x.id === tr.dataset.proofRow); if (entry) tbOpenEntryEditor(book, entry);
  }));
  $$('[data-proof-edit]').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); const entry = cache.entries.find(x => x.id === b.dataset.proofEdit); if (entry) tbOpenEntryEditor(book, entry); }));
  $('[data-proof-selall]')?.addEventListener('click', () => {
    const list = tbFilteredEntries(book, cache).slice((TB_UI.proof.page - 1) * 40, TB_UI.proof.page * 40);
    list.forEach(e => TB_UI.proof.selected.add(e.id)); renderRoute();
  });
  $('[data-proof-clear]')?.addEventListener('click', () => { TB_UI.proof.selected.clear(); renderRoute(); });
  $('[data-proof-prev]')?.addEventListener('click', () => { TB_UI.proof.page--; renderRoute(); });
  $('[data-proof-next]')?.addEventListener('click', () => { TB_UI.proof.page++; renderRoute(); });
  $('[data-proof-add]')?.addEventListener('click', () => tbOpenEntryEditor(book, null));
  $('[data-proof-confirm]')?.addEventListener('click', async () => {
    const entries = cache.entries.filter(e => TB_UI.proof.selected.has(e.id));
    if (!entries.length) { toast('先选择词条', 'warn'); return; }
    /* 批量确认：先按数据层准入分组，展示可确认/不可确认及原因，再二次确认。
       真正的写入仍由 TB.confirmEntries 逐条再查一次，防止前端被绕过。 */
    const checks = entries.map(e => ({ e, gate: TB.admissionCheck(e, book) }));
    const okList = checks.filter(c => c.gate.ok).map(c => c.e);
    const blocked = checks.filter(c => !c.gate.ok);
    if (!okList.length) {
      toast(`选中 ${entries.length} 条，全部未通过准入：` + blocked.slice(0, 3).map(c => `${c.e.word}（${c.gate.reasons[0].message}）`).join('；'), 'warn', 8000);
      return;
    }
    const detail = blocked.slice(0, 8).map(c => `${c.e.word}：${c.gate.reasons.map(r => r.message).join('、')}`).join('\n');
    const ask = `选中 ${entries.length} 条\n可确认 ${okList.length} 条\n不可确认 ${blocked.length} 条`
      + (blocked.length ? `\n\n不可确认原因：\n${detail}${blocked.length > 8 ? '\n…' : ''}` : '')
      + '\n\n确认后仍可在操作日志中撤销。';
    if (!await confirmDialog(ask, { okText: `确认 ${okList.length} 条` })) return;
    const r = await TB.confirmEntries(okList, book);
    await TB.recount(book); TB_UI.proof.selected.clear();
    const failed = (r.blocked || []).length;
    toast(`已确认 ${r.merged} 条，未通过 ${blocked.length + failed} 条`, (blocked.length + failed) ? 'warn' : 'ok', 6000);
    if (failed) toast('部分条目在写入时被准入拦截：' + (r.blocked[0].message || ''), 'warn', 8000);
    renderRoute();
  });
  $('[data-proof-del]')?.addEventListener('click', async () => {
    const ids = [...TB_UI.proof.selected];
    if (!ids.length) { toast('先选择词条', 'warn'); return; }
    if (!await confirmDialog(`删除 ${ids.length} 个词条及其教材来源？全局主档中其他来源保留。`, { danger: true, okText: '删除' })) return;
    for (const id of ids) {
      const e = cache.entries.find(x => x.id === id);
      if (e?.masterWordId) await TB.removeSource(e.masterWordId, e.id);
    }
    await TB.deleteEntries(ids); TB_UI.proof.selected.clear(); await TB.recount(book); toast('词条已删除', 'ok'); renderRoute();
  });
  $('[data-proof-ai]')?.addEventListener('click', async () => {
    let entries = cache.entries.filter(e => TB_UI.proof.selected.has(e.id));
    if (!entries.length) entries = tbFilteredEntries(book, cache).slice(0, 8);
    if (!entries.length) { toast('没有可补充的词条', 'warn'); return; }
    if (!KeyStore.get('gemini')) { toast('请先在 OCR 设置中填写 Gemini API Key', 'warn', 4000); return; }
    if (!await confirmDialog(`将 ${Math.min(entries.length, 8)} 个单词发送给 Gemini 补充释义、搭配与例句。教材原文不会被覆盖。`, { okText: '开始补充' })) return;
    toast('AI 补充中…', 'info');
    try {
      let n = 0;
      for (let i = 0; i < entries.length; i += 8) n += await tbEnrichEntries(book, entries.slice(i, i + 8));
      toast(`已补充 ${n} 个单词，教材原文保持不变`, 'ok', 4000); renderRoute();
    } catch (e) { toast('AI 补充失败：' + e.message, 'bad', 5000); }
  });
}

async function tbOpenEntryEditor(book, entry, presetPage = 1) {
  const isNew = !entry;
  const cache = TB_CACHE[book.id];
  const e = entry || {
    id: `${book.id}:e:manual:${Date.now()}:${Math.random().toString(36).slice(2, 5)}`,
    bookId: book.id, pageNo: presetPage, printedPage: null,
    order: cache.entries.reduce((n, x) => Math.max(n, x.order || 0), 0) + 1,
    word: '', phonetic: '', pos: '', meaning: '', definition: '', partId: '', partTitle: '',
    lessonId: '', lessonTitle: '', bbox: null, confidence: 1, needsReview: false, confirmed: false,
    provenance: 'manual', sourceText: '', masterWordId: '', ai: null, userEdited: true
  };
  const page = cache.pages.find(p => p.pageNo === e.pageNo);
  const lessons = TB.lessons(book);
  const host = openModal({
    title: isNew ? '添加教材词条' : `校对词条 · ${e.word}`,
    wide: true,
    body: `<div class="grid" style="grid-template-columns:minmax(0,0.9fr) minmax(0,1.1fr);align-items:start">
      <div>${page ? `<div class="img-viewer" style="max-height:52vh;overflow:auto"><img id="entry-page-img" src="${safeImg(page.thumb || '')}" style="max-height:52vh;object-fit:contain"></div><div class="tiny muted" style="margin-top:5px">PDF 第 ${e.pageNo} 页${e.printedPage ? ' · 书页 ' + e.printedPage : ''}</div>` : '<div class="empty" style="padding:30px">该词条没有关联页面</div>'}
        <div class="row wrap" style="gap:6px;margin-top:10px"><span class="badge ${e.provenance === 'ai' ? 'purple' : e.provenance === 'text' ? 'info' : 'muted'}">${e.provenance === 'text' ? '文字层提取' : e.provenance === 'gemini' ? 'Gemini 识别' : e.provenance === 'paddle' ? 'PaddleOCR' : e.provenance === 'bridge' ? '外部桥接' : e.provenance === 'csv' ? 'CSV 导入' : '人工录入'}</span>${e.sourceText ? '<span class="tiny muted">原始行已保留</span>' : ''}</div>
      </div>
      <div class="form-grid">
        <div class="field full"><label>英语单词 *</label><input class="input en" id="ee-word" value="${esc(e.word)}"></div>
        <div class="field"><label>音标</label><input class="input mono" id="ee-phonetic" value="${esc(e.phonetic || '')}"></div>
        <div class="field"><label>词性</label><input class="input" id="ee-pos" value="${esc(e.pos || '')}"></div>
        <div class="field full"><label>中文释义 *</label><textarea class="textarea" id="ee-meaning" style="min-height:60px">${esc(e.meaning || '')}</textarea></div>
        <div class="field full"><label>英文释义（原书有则填）</label><textarea class="textarea" id="ee-definition" style="min-height:52px">${esc(e.definition || '')}</textarea></div>
        <div class="field"><label>原书顺序</label><input class="input" type="number" id="ee-order" value="${esc(e.order)}"></div>
        <div class="field"><label>所属 Lesson</label><select class="select" id="ee-lesson"><option value="">未归属</option>${lessons.map(l => `<option value="${l.id}" ${e.lessonId === l.id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select></div>
        <div class="field"><label>词汇等级</label><select class="select" id="ee-level"><option value="">未标注</option>${TB.levels(book).concat(e.level && !TB.levels(book).includes(e.level) ? [e.level] : []).map(lv => `<option value="${esc(lv)}" ${e.level === lv ? 'selected' : ''}>${esc(lv)}</option>`).join('')}</select></div>
        <div class="field full"><label>置信度 / 状态</label><div class="row"><span class="badge ${tbEntryStatus(e)[0]}">${tbEntryStatus(e)[1]}</span><span class="small muted">${Math.round((e.confidence || 0) * 100)}%</span><span class="spacer"></span><label class="check"><input type="checkbox" id="ee-confirm" ${e.confirmed ? 'checked' : ''}><span>确认并合并到全局词库</span></label></div></div>
      </div>
    </div>
    ${e.ai ? `<div class="hr"></div><div class="card" style="box-shadow:none;background:var(--purple-soft)"><div class="card-b"><div class="row"><span class="badge purple">AI 补充</span><span class="tiny muted">不覆盖教材原文</span><span class="spacer"></span><button class="btn sm ghost" id="ee-clear-ai">${icon('trash')} 清除 AI 补充</button></div><div class="small" style="margin-top:6px">${esc(e.ai.distinction || '')}</div>${(e.ai.collocations || []).length ? `<div class="pill-list" style="margin-top:6px">${e.ai.collocations.map(x => `<span class="pill">${esc(x)}</span>`).join('')}</div>` : ''}</div></div>` : ''}
    <div id="ee-msg" class="small" style="margin-top:8px"></div>`,
    footer: `<button class="btn danger" id="ee-delete">${icon('trash')} 删除</button><span class="spacer"></span><button class="btn" data-modal-close>取消</button><button class="btn primary" id="ee-save">保存</button>`
  });
  if (page) TB.pageImage(page.id).then(src => { const img = $('#entry-page-img', host); if (img && src) img.src = src; });
  $('#ee-clear-ai', host)?.addEventListener('click', async () => {
    if (!await confirmDialog('清除这条词条的 AI 补充？教材原文与人工修改不会受影响。', { okText: '清除' })) return;
    await tbClearAi(e); await TB.recount(book); closeModal(); toast('已清除 AI 补充', 'ok'); renderRoute();
  });
  $('#ee-delete', host).addEventListener('click', async () => {
    if (!await confirmDialog('删除这个词条？', { danger: true, okText: '删除' })) return;
    if (e.masterWordId) await TB.removeSource(e.masterWordId, e.id);
    await TB.deleteEntries(e.id); closeModal(); await TB.recount(book); toast('词条已删除', 'ok'); renderRoute();
  });
  $('#ee-save', host).addEventListener('click', async () => {
    const word = $('#ee-word', host).value.trim();
    const meaning = $('#ee-meaning', host).value.trim();
    if (!word) { toast('单词不能为空', 'warn'); return; }
    if (!meaning) { toast('中文释义不能为空；无法识别的内容请保留低置信度而不是编造', 'warn', 4500); return; }
    const oldWord = e.word;
    const oldMaster = e.masterWordId;
    if (oldMaster && TB.normalize(oldWord) !== TB.normalize(word)) { await TB.removeSource(oldMaster, e.id); e.masterWordId = ''; }
    e.word = word; e.phonetic = $('#ee-phonetic', host).value.trim(); e.pos = $('#ee-pos', host).value.trim();
    e.meaning = meaning; e.definition = $('#ee-definition', host).value.trim();
    e.order = +$('#ee-order', host).value || e.order;
    e.level = $('#ee-level', host).value || '';
    const lesson = lessons.find(l => l.id === $('#ee-lesson', host).value);
    const prevLessonId = e.lessonId;
    e.lessonId = lesson ? lesson.id : ''; e.lessonTitle = lesson ? lesson.title : ''; e.partId = lesson ? (lesson.partId || '') : '';
    if (e.lessonId !== prevLessonId) e.lessonOverridden = true;
    const wasConfirmed = e.confirmed;
    const wantConfirm = $('#ee-confirm', host).checked;
    e.userEdited = true; e.updatedAt = Date.now();
    await DB.put('bookentries', e);

    let gateErr = null;
    if (wantConfirm) {
      /* 入库必须走数据层准入；复选框不再直接写 confirmed */
      try {
        if (wasConfirmed && e.masterWordId) await TB.syncMasterFromEntry(e);
        else await tbConfirmEntry(book, e, { note: '词条编辑弹窗确认' });
      } catch (err) { gateErr = err; }
    } else if (wasConfirmed) {
      try { await tbUnconfirmEntry(book, e, { note: '编辑弹窗取消确认' }); } catch (err) { }
    } else if (e.masterWordId) {
      await TB.syncMasterFromEntry(e);
    }

    await TB.recount(book); closeModal();
    if (gateErr) {
      const why = (gateErr.reasons || []).map(r => r.message).join('、') || gateErr.message;
      toast('字段已保存，但未通过入库准入：' + why, 'warn', 9000);
    } else {
      toast(wantConfirm ? '已保存并确认入库' : '已保存，尚未确认', 'ok');
    }
    renderRoute();
  });
}

/* ---------------- 学习入口 ---------------- */
function tbRenderStudy(book, cache) {
  const confirmed = cache.entries.filter(e => e.confirmed && e.masterWordId);
  const lessons = TB.lessons(book);
  const mistakes = STATE.mistakes.filter(m => m.bookId === book.id || (m.bookSources || []).some(x => x.bookId === book.id));
  return `
  <div class="grid g4" style="margin-bottom:16px">
    ${statCard('可听写词条', confirmed.length, '仅统计已确认并入库', { icon: 'headphones' })}
    ${statCard('Lesson', lessons.length, `覆盖 ${new Set(confirmed.map(e => e.lessonId)).size} 个`, { icon: 'layers' })}
    ${statCard('本教材错题', mistakes.length, '含跨教材共用主档', { icon: 'alert' })}
    ${statCard('原书顺序', confirmed.length ? '已保留' : '—', '随机练习不修改原始顺序', { icon: 'bookOpen' })}
  </div>
  <div class="grid" style="grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);align-items:start">
    <div class="card">
      <div class="card-h"><h3>按教材开始听写</h3></div>
      <div class="card-b">
        <div class="form-grid">
          <div class="field"><label>范围</label><select class="select" id="tb-study-scope"><option value="book">全书</option><option value="part">按 Part</option><option value="lessons">按 Lesson 范围</option></select></div>
          <div class="field"><label>Part</label><select class="select" id="tb-study-part"><option value="">全部 Part</option>${TB.parts(book).map(p => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}</select></div>
          <div class="field"><label>起始 Lesson</label><select class="select" id="tb-study-from"><option value="">从第一个 Lesson</option>${lessons.map(l => `<option value="${l.id}">${esc(l.title)}</option>`).join('')}</select></div>
          <div class="field"><label>结束 Lesson</label><select class="select" id="tb-study-to"><option value="">到最后一个 Lesson</option>${lessons.map(l => `<option value="${l.id}">${esc(l.title)}</option>`).join('')}</select></div>
          <div class="field"><label>听写方式</label><select class="select" id="tb-study-mode"><option value="en">英语发音 → 拼写</option><option value="zh">中文释义 → 英语</option><option value="reverse">英语 → 中文释义</option><option value="mixed">混合</option></select></div>
          <div class="field"><label>每轮题量</label><select class="select" id="tb-study-count">${[10, 20, 30, 50, 100].map(n => `<option ${n === 30 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="field"><label>顺序</label><select class="select" id="tb-study-order"><option value="original">原书顺序</option><option value="random" selected>随机抽取</option></select></div>
          <div class="field"><label>词汇等级</label><select class="select" id="tb-study-level"><option value="">全部等级</option>${TB.levels(book).map(lv => `<option value="${esc(lv)}">${esc(lv)}</option>`).join('')}</select></div>
        </div>
        <div class="row wrap" style="gap:8px;margin-top:14px"><button class="btn primary" id="tb-study-start">${icon('headphones')} 开始听写</button><button class="btn" id="tb-study-paper">${icon('printer')} 生成纸笔试卷</button><button class="btn ghost" id="tb-book-mistakes" ${mistakes.length ? '' : 'disabled'}>${icon('alert')} 全书错词</button><span class="spacer"></span><button class="btn ghost" data-nav="#/mistakes">查看错题本</button></div>
        <div class="hint" style="margin-top:9px">随机抽取在运行时进行，不改写词条的 order、Lesson 或页码。</div>
      </div>
    </div>
    <div class="card">
      <div class="card-h"><h3>Lesson 列表</h3><span class="small muted">${lessons.length} 个</span></div>
      <div class="card-b" style="max-height:520px;overflow:auto">
        ${lessons.length ? lessons.map(l => {
          const es = confirmed.filter(e => e.lessonId === l.id);
          const ms = mistakes.filter(m => m.lessonId === l.id || (m.bookSources || []).some(x => x.lessonId === l.id));
          return `<div class="row" style="gap:8px;padding:8px 0;border-bottom:1px solid var(--border)">
            <div style="flex:1;min-width:0"><b style="font-size:13px">${esc(l.title)}</b><div class="tiny muted">${l.startPage ? `P${l.startPage}${l.endPage ? '–P' + l.endPage : ''}` : '未设置页码'} · ${es.length} 词 · 错题 ${ms.length}</div></div>
            <button class="btn sm ghost" data-tb-lesson-study="${l.id}" ${es.length ? '' : 'disabled'}>听写</button>
            <button class="btn sm ghost" data-tb-lesson-mistakes="${l.id}" ${ms.length ? '' : 'disabled'}>错词</button>
          </div>`;
        }).join('') : '<div class="small muted">还没有 Lesson。请先校对目录。</div>'}
      </div>
    </div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-h"><h3>导出与联动</h3></div><div class="card-b row wrap" style="gap:8px">
    <button class="btn" data-tb-export="${book.id}">${icon('download')} 导出教材词库</button>
    <a class="btn" href="#/vocabulary">${icon('book')} 全局单词档案</a>
    <a class="btn" href="#/review">${icon('refresh')} 间隔复习</a>
    <a class="btn" href="#/ocr">${icon('camera')} 手写批改</a>
    <span class="hint" style="margin-left:auto">试卷题号会携带 bookId / lessonId / wordId，批改后错题自动关联本教材。</span>
  </div></div>`;
}

function tbMountStudy(book) {
  $('#tb-study-start')?.addEventListener('click', () => tbLaunchStudy(book, false));
  $('#tb-study-paper')?.addEventListener('click', () => tbLaunchPaper(book));
  $('#tb-book-mistakes')?.addEventListener('click', () => tbStartBookMistakes(book));
  $$('[data-tb-lesson-study]').forEach(b => b.addEventListener('click', () => tbStartLessonStudy(book, b.dataset.tbLessonStudy)));
  $$('[data-tb-lesson-mistakes]').forEach(b => b.addEventListener('click', () => tbStartLessonMistakes(book, b.dataset.tbLessonMistakes)));
}

function tbStudyScope(book) {
  const scope = $('#tb-study-scope')?.value || 'book';
  let partId = '';
  let lessonIds = [];
  if (scope === 'part') partId = $('#tb-study-part')?.value || '';
  if (scope === 'lessons') {
    const all = TB.lessons(book);
    const from = $('#tb-study-from')?.value;
    const to = $('#tb-study-to')?.value;
    let a = all.findIndex(l => l.id === from); let b = all.findIndex(l => l.id === to);
    if (a < 0) a = 0; if (b < 0) b = all.length - 1;
    if (a > b) [a, b] = [b, a];
    lessonIds = all.slice(a, b + 1).map(l => l.id);
  }
  return { partId, lessonIds };
}

function tbLaunchStudy(book, mistakesOnly, extra = {}) {
  const scope = tbStudyScope(book);
  const chosen = (extra.lessonIds && extra.lessonIds.length) ? extra.lessonIds : scope.lessonIds;
  const base = dictOptions();
  const opts = {
    ...base, source: 'textbook', textbookId: book.id, tbPart: extra.partId || scope.partId,
    tbLessonIds: [], tbLessonFrom: chosen[0] || '', tbLessonTo: chosen[chosen.length - 1] || '',
    tbOrder: extra.order || $('#tb-study-order')?.value || 'original',
    mode: extra.mode || $('#tb-study-mode')?.value || 'en', count: +($('#tb-study-count')?.value || 30),
    tbLevel: $('#tb-study-level')?.value || '',
    tbMistakeWordIds: mistakesOnly ? (extra.wordIds || []) : []
  };
  sessionStorage.setItem('evlab.dict.options', JSON.stringify(opts));
  location.hash = '#/dictation';
}

function tbStartLessonStudy(book, lessonId) {
  const lesson = TB.lessons(book).find(l => l.id === lessonId);
  const count = Math.min(30, Math.max(10, (TB_CACHE[book.id]?.entries || []).filter(e => e.lessonId === lessonId && e.confirmed).length));
  tbLaunchStudy(book, false, { lessonIds: [lessonId], mode: 'en', order: 'original' });
  toast(`已选择 ${lesson ? lesson.title : '本课'} · ${count} 词范围`, 'info');
}

function tbStartBookMistakes(book) {
  const ids = new Set();
  STATE.mistakes.filter(m => m.bookId === book.id || (m.bookSources || []).some(x => x.bookId === book.id)).forEach(m => { if (m.refId) ids.add(m.refId); });
  if (!ids.size) { toast('本教材没有错词', 'warn'); return; }
  tbLaunchStudy(book, true, { lessonIds: [], wordIds: [...ids], mode: 'en', order: 'original' });
}

function tbStartLessonMistakes(book, lessonId) {
  const ids = new Set();
  STATE.mistakes.filter(m => m.lessonId === lessonId || (m.bookSources || []).some(x => x.bookId === book.id && x.lessonId === lessonId)).forEach(m => { if (m.refId) ids.add(m.refId); });
  if (!ids.size) { toast('本课没有错词', 'warn'); return; }
  tbLaunchStudy(book, true, { lessonIds: [lessonId], wordIds: [...ids], mode: 'en', order: 'original' });
}

function tbLaunchPaper(book) {
  const scope = tbStudyScope(book);
  Object.assign(PAPER_OPTS, {
    title: `${book.title} 教材听写`, count: +($('#tb-study-count')?.value || 30), source: 'textbook',
    textbookId: book.id, tbPart: scope.partId, tbLessonIds: [], tbLessonFrom: scope.lessonIds[0] || '',
    tbLessonTo: scope.lessonIds[scope.lessonIds.length - 1] || '', tbLevel: $('#tb-study-level')?.value || '',
    type: 'zh', perPage: 10, showNumber: true, blanks: true, includeAnswerSheet: true,
    tbOrder: $('#tb-study-order')?.value || 'original'
  });
  location.hash = '#/paper';
}

/* ---------------- 导入导出 ---------------- */
function tbPickEntriesFile(book) {
  const input = document.createElement('input'); input.type = 'file'; input.accept = '.csv,.json,text/csv,application/json';
  input.addEventListener('change', async () => {
    const f = input.files[0]; if (!f) return;
    const text = await f.text();
    if (/\.json$/i.test(f.name)) {
      try {
        const data = JSON.parse(text); const arr = Array.isArray(data) ? data : data.entries;
        if (!Array.isArray(arr)) throw new Error('JSON 需要是词条数组，或包含 entries 数组');
        const alias = {
          word: ['word', '单词'], phonetic: ['phonetic', '音标'], pos: ['pos', 'partOfSpeech', '词性'],
          meaning: ['meaning', '中文释义'], definition: ['definition', '英文释义'],
          lesson: ['lesson', 'Lesson'], part: ['part', 'Part'], order: ['order', '原书顺序'],
          page: ['page', 'pdfPage', 'PDF页码'], printedPage: ['printedPage', '印刷页码'], level: ['level', '词汇等级']
        };
        const mapping = {};
        Object.entries(alias).forEach(([target, keys]) => {
          const k = keys.find(k => arr[0] && Object.prototype.hasOwnProperty.call(arr[0], k));
          if (k) mapping[target] = k;
        });
        const r = await tbImportRows(book, arr, mapping);
        toast(`JSON 导入：${r.entries} 条，合并 ${r.merged} 条`, 'ok', 4000); renderRoute();
      } catch (e) { toast('JSON 导入失败：' + e.message, 'bad', 5000); }
      return;
    }
    tbOpenCsvMapping(book, text, f.name);
  });
  input.click();
}

function tbOpenCsvMapping(book, text, filename) {
  const rows = parseCSV(text);
  if (!rows.length) { toast('CSV 为空', 'bad'); return; }
  const headers = rows[0], body = rows.slice(1);
  const fields = [['word', '单词 *'], ['phonetic', '音标'], ['pos', '词性'], ['meaning', '中文释义'], ['definition', '英文释义'], ['level', '词汇等级'], ['lesson', 'Lesson'], ['part', 'Part'], ['order', '原书顺序'], ['page', 'PDF 页码'], ['printedPage', '印刷页码']];
  const guess = (h) => {
    const s = h.toLowerCase().replace(/[\s_-]/g, '');
    if (/word|单词/.test(s)) return 'word';
    if (/phonetic|ipa|音标/.test(s)) return 'phonetic';
    if (/pos|partofspeech|词性/.test(s)) return 'pos';
    if (/meaning|释义|中文/.test(s)) return 'meaning';
    if (/definition|英文释义/.test(s)) return 'definition';
    if (/lesson|课/.test(s)) return 'lesson';
    if (/part/.test(s)) return 'part';
    if (/order|顺序/.test(s)) return 'order';
    if (/printed|印刷/.test(s)) return 'printedPage';
    if (/page|页码/.test(s)) return 'page';
    return '';
  };
  const mapping = {}; headers.forEach(h => { const g = guess(h); if (g && !mapping[g]) mapping[g] = h; });
  const host = openModal({
    title: '教材 CSV 导入 · 字段匹配',
    wide: true,
    body: `<div class="row wrap" style="gap:6px;margin-bottom:10px"><span class="badge info">${esc(filename)}</span><span class="badge">${body.length} 行</span></div>
      <div class="grid g2" style="gap:10px">${fields.map(([k, label]) => `<div class="field"><label>${label}</label><select class="select" data-tbmap="${k}"><option value="">— 不导入 —</option>${headers.map(h => `<option value="${esc(h)}" ${mapping[k] === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></div>`).join('')}</div>
      <div class="hint" style="margin-top:10px">没有 Lesson 列时，词条可在校对页逐条归属；页码用于关联原书页面。</div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="tbmap-do">导入</button>`
  });
  $('#tbmap-do', host).addEventListener('click', async () => {
    const map = {}; $$('[data-tbmap]', host).forEach(s => { if (s.value) map[s.dataset.tbmap] = s.value; });
    if (!map.word) { toast('必须指定单词列', 'warn'); return; }
    const objects = body.map(r => { const o = {}; headers.forEach((h, i) => o[h] = r[i] || ''); return o; });
    try {
      const res = await tbImportRows(book, objects, map);
      closeModal(); toast(`导入 ${res.entries} 条，合并 ${res.merged} 条`, 'ok', 4000); renderRoute();
    } catch (e) { toast(e.message, 'bad'); }
  });
}

function tbOpenExport(book) {
  const host = openModal({
    title: '导出教材词库',
    body: `<div class="small muted" style="line-height:1.7">导出包含原书顺序、Part、Lesson、PDF 页码、印刷页码、教材原文与确认状态。仅用于个人学习管理。</div>
      <div class="stack" style="gap:8px;margin-top:12px"><button class="btn" id="tb-exp-csv">${icon('download')} 导出 CSV</button><button class="btn" id="tb-exp-json">${icon('download')} 导出 JSON</button></div>`,
    footer: `<button class="btn" data-modal-close>关闭</button>`
  });
  const getAll = async () => await TB.entries(book.id, true);
  $('#tb-exp-csv', host).addEventListener('click', async () => {
    const entries = await getAll();
    const rows = TB.exportRows(book, entries);
    const header = Object.keys(rows[0] || { 原书顺序: '', 单词: '' });
    const csv = [header, ...rows.map(r => header.map(h => r[h]))];
    downloadFile(`${book.title}-词库-${todayKey()}.csv`, '\uFEFF' + toCSV(csv), 'text/csv;charset=utf-8');
    toast('CSV 已导出', 'ok');
  });
  $('#tb-exp-json', host).addEventListener('click', async () => {
    const entries = await getAll();
    downloadFile(`${book.title}-词库-${todayKey()}.json`, JSON.stringify({ book: { id: book.id, title: book.title, publisher: book.publisher, edition: book.edition, isbn: book.isbn }, toc: book.toc, entries }, null, 2), 'application/json');
    toast('JSON 已导出', 'ok');
  });
}

/* ---------------- 任务进度回调 ---------------- */
window.tbOnJobUpdate = function (job, force) {
  const bar = document.querySelector('#tb-job-bar');
  const text = document.querySelector('#tb-job-text');
  if (bar) bar.style.width = tbJobProgress(job) + '%';
  if (text) text.textContent = `${job.currentBatch ? `第 ${job.currentBatch}/${Math.ceil(job.total / (job.batchSize || 5))} 批 · ` : ''}${job.processed} / ${job.total} 页 · 成功 ${job.success} · 失败 ${job.failed}`;
  if (force && CURRENT_ROUTE.name === 'textbooks' && CURRENT_ROUTE.param === job.bookId) {
    setTimeout(renderRoute, 30);
  }
};

/* ============================================================
   跨页与未分配内容校对
   ------------------------------------------------------------
   这一页只做「呈现 + 由人确认」：
   - 未分配片段不会因为本页存在而被自动合并到某个单词；
   - 可疑词头不会被自动删除，只标待判；
   - 字段修正永远保留原始 OCR（entry.originalFields）。
   ============================================================ */

function tbFragText(f) {
  return String((f && (f.text || f.meaning || f.definition || f.example)) || '').trim();
}

function tbReviewCollect(book, cache) {
  const entries = cache.entries || [];
  const pages = cache.pages || [];
  const edge = [];
  pages.forEach(p => { if (p.edgeReview) edge.push({ page: p, r: p.edgeReview }); });
  edge.sort((a, b) => (a.r.prevPageNo || 0) - (b.r.prevPageNo || 0));

  const unassigned = [];
  pages.forEach(p => {
    (p.continuationFragments || []).forEach((f, i) => {
      if (f.unassigned && !f.invalid && f.reviewAction !== 'invalid') unassigned.push({ page: p, frag: f, index: i });
    });
  });

  const suspect = entries.filter(e => e.suspectHeadword && !e.headwordVerdict && !e.notEntry);

  const byPage = {};
  entries.forEach(e => { (byPage[e.pageNo] = byPage[e.pageNo] || []).push(e); });
  const fieldRows = [];
  entries.forEach(e => {
    const iss = tbFieldIssues(e, { siblings: byPage[e.pageNo] || [] });
    if (iss.length) fieldRows.push({ e, iss });
  });
  return { edge, unassigned, suspect, fieldRows };
}

function tbHostOptions(cache, pageNo, frag) {
  const all = (cache.entries || []).filter(e => !e.notEntry);
  const same = all.filter(e => e.pageNo === pageNo);
  const near = all.filter(e => e.pageNo !== pageNo && Math.abs((e.pageNo || 0) - pageNo) <= 1);
  const ord = frag && frag.originalOrder != null ? +frag.originalOrder : null;
  // 同页优先，并按「原书序距离」排序：片段的释义多半属于紧邻的那个词条
  same.sort((a, b) => {
    const da = ord == null ? 0 : Math.abs((a.originalOrder || 0) - ord);
    const db = ord == null ? 0 : Math.abs((b.originalOrder || 0) - ord);
    return da - db;
  });
  near.sort((a, b) => (a.pageNo - b.pageNo) || (a.order - b.order));
  const label = (e) => `P${e.pageNo} · ${e.word}` +
    (e.column ? ' · ' + (e.column === 'left' ? '左栏' : e.column === 'right' ? '右栏' : '单栏') : '') +
    (e.originalOrder != null ? ' #' + e.originalOrder : '');
  return same.concat(near).map(e => ({ id: e.id, label: label(e) }));
}

function tbReviewEdgeRow(x) {
  const r = x.r;
  const conts = (r.parsed && r.parsed.continuations) || [];
  const badge = { possible_continuation: 'warn', completed_in_previous: 'ok', new_entry: 'info', uncertain: 'muted' };
  return `<div class="card" style="background:var(--surface-2);margin-bottom:8px">
    <div class="row wrap" style="gap:8px">
      <b>p${r.prevPageNo} → p${r.curPageNo}</b>
      <span class="badge ${r.pending ? 'warn' : 'ok'}">已挂接 ${r.applied || 0}${r.pending ? ' · 待确认 ' + r.pending : ''}</span>
      <span class="spacer"></span>
      <span class="tiny muted">${esc(r.model || '')}${r.usage && r.usage.totalTokenCount ? ' · ' + r.usage.totalTokenCount + ' tokens' : ''}</span>
    </div>
    ${conts.length ? conts.map((c, i) => `<div style="border-top:1px solid var(--line);padding:8px 0">
      <div class="row wrap" style="gap:6px">
        <span class="badge ${badge[c.relation] || 'muted'}">${esc(c.relation)}</span>
        <span class="small">候选：<b>${esc(c.candidatePreviousWord || '（无）')}</b></span>
        <span class="tiny muted">置信 ${c.confidence == null ? '-' : c.confidence}</span>
      </div>
      <div class="small" style="margin-top:5px;white-space:pre-wrap">${esc(c.text)}</div>
      <div class="tiny muted" style="margin-top:3px">依据：${esc(c.evidence || '（未给出）')}</div>
      <div class="row wrap" style="gap:6px;margin-top:6px">
        <button class="btn sm" data-rv-act="cont-attach" data-page="${r.curPageNo}" data-idx="${i}">关联到候选词条</button>
        <button class="btn sm ghost" data-rv-act="cont-pick" data-page="${r.curPageNo}" data-idx="${i}">选择其他词条</button>
        <button class="btn sm ghost" data-rv-act="cont-keep" data-page="${r.curPageNo}" data-idx="${i}">保留为待编辑片段</button>
      </div>
    </div>`).join('') : `<div class="small muted" style="margin-top:5px">本次复核未发现下一页顶部有续接文本。</div>`}
  </div>`;
}

function tbRenderReview(book, cache) {
  const D = tbReviewCollect(book, cache);
  const applied = D.edge.reduce((n, x) => n + (x.r.applied || 0), 0);
  const pending = D.edge.reduce((n, x) => n + (x.r.pending || 0), 0);
  const edgePending = tbEdgePendingList(cache);

  return `
  <div class="grid g4" style="margin-bottom:16px">
    ${statCard('边缘复核', D.edge.length, `已调用 ${D.edge.length} 组 · 已挂接 ${applied} · 待确认 ${pending}`, { icon: 'link' })}
    ${statCard('未分配片段', D.unassigned.length, '保留原文，不自动合并', { icon: 'alert' })}
    ${statCard('可疑词头', D.suspect.length, '标记待判，不自动删除', { icon: 'clipboard' })}
    ${statCard('字段待修正', D.fieldRows.length, '原始 OCR 永久保留', { icon: 'edit' })}
  </div>

  <div class="card" style="margin-bottom:16px">
    <div class="card-h"><h3>跨页待确认结果（独立列表）</h3><span class="badge ${edgePending.length ? 'warn' : 'ok'}">${edgePending.length} 条</span>
      <span class="spacer"></span><button class="btn sm ghost" data-rv-goto-queue>在人工校对队列中逐条处理</button></div>
    <div class="card-b">
      <div class="hint" style="margin-bottom:8px">下面每组同时给出上页与下页原图、上页末词条、下页候选词与模型识别出的续文。<b>只有你点「确认并合并」后才会写进词条</b>；未确认的一律留在待办。</div>
      ${edgePending.length ? edgePending.map(x => `<div style="border-top:1px solid var(--line);padding:10px 0">
        <div class="row wrap" style="gap:8px"><b>P${x.prevPageNo} → P${x.curPageNo}</b>
          <span class="badge muted">${esc(x.relation)}</span>
          <span class="tiny muted">${esc(x.column)} · 候选 <b>${esc(x.candidatePreviousWord || '（无）')}</b> · 置信 ${x.confidence == null ? '-' : x.confidence}</span></div>
        <div class="grid g2" style="gap:10px;margin-top:8px">
          <div>${tbQPageImg(cache, x.prevPageNo, '上页 P' + x.prevPageNo + ' 原图')}${tbQPageImg(cache, x.curPageNo, '下页 P' + x.curPageNo + ' 原图')}
            <div class="tiny muted" style="margin-top:6px">上页末词条：<b>${esc(x.prevTailWord || '（无）')}</b></div></div>
          <div><div class="card" style="background:var(--surface-2);padding:8px">
            <div class="tiny muted">识别出的续文</div>
            <div class="small" style="white-space:pre-wrap;margin-top:5px">${esc(x.text || '（空）')}</div>
            <div class="tiny muted" style="margin-top:6px">依据：${esc(x.evidence || '（未给出）')}</div>
          </div><div class="hint" style="margin-top:8px">请对照左栏两页原图判断这是否延续上页末词条；确认动作在「人工校对队列 → 跨页续接待确认」中执行。</div></div>
        </div>
      </div>`).join('') : '<div class="small muted">没有待确认的跨页结果。</div>'}
    </div>
  </div>

  <div class="card" style="margin-bottom:16px">
    <div class="card-h"><h3>跨页边缘复核</h3><span class="small muted">相邻页左右栏上下边缘 · 独立视觉任务</span></div>
    <div class="card-b">
      ${D.edge.length ? D.edge.map(tbReviewEdgeRow).join('')
      : `<div class="small muted">还没有边缘复核结果。运行边缘复核脚本后会在这里逐组显示原文、候选词与依据。</div>`}
    </div>
  </div>

  <div class="card" style="margin-bottom:16px">
    <div class="card-h"><h3>未分配释义片段</h3><span class="badge ${D.unassigned.length ? 'warn' : 'ok'}">${D.unassigned.length} 条</span></div>
    <div class="card-b">
      <div class="hint" style="margin-bottom:8px">这些是模型输出里没有独立词头、也没有续接标记的文本。系统原样保留，不猜测归属。请逐条选择：关联到某个词条 / 创建独立条目 / 标记无效。</div>
      ${D.unassigned.length ? D.unassigned.map(u => `<div style="border-top:1px solid var(--line);padding:8px 0">
        <div class="row wrap" style="gap:6px"><b>P${u.page.pageNo}</b>
          <span class="tiny muted">${esc(u.frag.column === 'left' ? '左栏' : u.frag.column === 'right' ? '右栏' : '单栏')}${u.frag.originalOrder != null ? ' · 原书序 ' + u.frag.originalOrder : ''}${u.frag.reviewAction ? ' · 已处理：' + esc(u.frag.reviewAction) : ''}</span></div>
        <div class="small" style="margin-top:5px;white-space:pre-wrap">${esc(tbFragText(u.frag) || '（空）')}</div>
        <div class="row wrap" style="gap:6px;margin-top:6px">
          <button class="btn sm" data-rv-act="frag-pick" data-page="${u.page.pageNo}" data-frag="${u.index}">关联到词条</button>
          <button class="btn sm ghost" data-rv-act="frag-independent" data-page="${u.page.pageNo}" data-frag="${u.index}">创建独立条目</button>
          <button class="btn sm ghost" data-rv-act="frag-invalid" data-page="${u.page.pageNo}" data-frag="${u.index}">标记无效</button>
        </div>
      </div>`).join('') : `<div class="small muted">没有待处理的未分配片段。</div>`}
    </div>
  </div>

  <div class="card" style="margin-bottom:16px">
    <div class="card-h"><h3>可疑词头</h3><span class="badge ${D.suspect.length ? 'warn' : 'ok'}">${D.suspect.length} 条</span></div>
    <div class="card-b">
      <div class="hint" style="margin-bottom:8px">判定依据：无音标、无词性、出现在其他词条的释义/例句中、不在栏首。系统只标记，不删除原始识别结果。</div>
      ${D.suspect.length ? `<div class="table-wrap" style="border:0"><table class="table"><thead><tr><th>词</th><th>页</th><th>依据</th><th></th></tr></thead><tbody>
        ${D.suspect.map(e => `<tr><td><b>${esc(e.word)}</b></td><td>P${e.pageNo}</td><td class="small muted">${esc((e.headwordReasons || []).join('、'))}</td>
          <td style="text-align:right;white-space:nowrap">
            <button class="btn sm" data-rv-act="hw-entry" data-entry="${e.id}">确认是词条</button>
            <button class="btn sm ghost" data-rv-act="hw-notentry" data-entry="${e.id}">标记为非词条</button>
          </td></tr>`).join('')}
      </tbody></table></div>` : `<div class="small muted">没有待判的可疑词头。</div>`}
    </div>
  </div>

  <div class="card">
    <div class="card-h"><h3>字段污染待修正</h3><span class="badge ${D.fieldRows.length ? 'warn' : 'ok'}">${D.fieldRows.length} 条</span></div>
    <div class="card-b">
      <div class="hint" style="margin-bottom:8px">按「中文释义只放中文、英文释义只放英文、例句与译文分列」检查。修正时原始 OCR 会完整快照到 originalFields，永不覆盖。</div>
      ${D.fieldRows.length ? `<div class="table-wrap" style="border:0"><table class="table"><thead><tr><th>词</th><th>页</th><th>问题</th><th></th></tr></thead><tbody>
        ${D.fieldRows.slice(0, 200).map(r => `<tr><td><b>${esc(r.e.word)}</b></td><td>P${r.e.pageNo}</td>
          <td class="small muted">${esc(r.iss.map(i => i.type).join('、'))}${r.e.fieldFixStatus === 'fixed' ? ' <span class="badge ok">已修正</span>' : ''}</td>
          <td style="text-align:right"><button class="btn sm ghost" data-rv-act="fix-edit" data-entry="${r.e.id}">查看/修正</button></td></tr>`).join('')}
      </tbody></table></div>` : `<div class="small muted">没有检测到字段污染。</div>`}
    </div>
  </div>`;
}

function tbPickHostEntry(cache, pageNo, cb, frag) {
  const opts = tbHostOptions(cache, pageNo, frag);
  const host = openModal({
    title: '选择要关联的词条',
    body: `<div class="stack" style="gap:8px">
      <div class="hint">只列出相邻页的词条，避免跨课误挂。关联只追加原文，不会覆盖已有释义。</div>
      ${opts.length ? opts.map(o => `<button class="btn" data-pick="${o.id}">${esc(o.label)}</button>`).join('') : '<div class="small muted">相邻页没有可关联的词条。</div>'}
    </div>`,
    footer: `<button class="btn" data-modal-close>取消</button>`
  });
  $$('[data-pick]', host).forEach(b => b.addEventListener('click', async () => {
    closeModal();
    await cb(b.dataset.pick);
  }));
}

function tbOpenFieldFix(e) {
  const orig = tbSnapshotOriginalFields(e);
  const sug = tbSuggestFieldSplit(e);
  const val = (k) => {
    if (e.correctedFields && Object.prototype.hasOwnProperty.call(e.correctedFields, k)) return e.correctedFields[k];
    if (sug[k] != null) return sug[k];
    return e[k] == null ? '' : e[k];
  };
  const fields = ['word', 'phonetic', 'pos', 'meaning', 'definition', 'example', 'exampleTranslation'];
  const host = openModal({
    title: '字段修正：' + e.word,
    wide: true,
    body: `<div class="hint">原始 OCR 会完整保留在 originalFields，不会被覆盖。带「拆分建议」的字段是系统按排版结构预填的，请核对后再保存。</div>
      <div class="form-grid" style="margin-top:10px">
        ${fields.map(k => `<div class="field ${k === 'meaning' || k === 'definition' || k === 'example' ? 'full' : ''}">
          <label>${k}${sug[k] != null ? ' <span class="badge info">拆分建议</span>' : ''}</label>
          <textarea class="textarea" data-fix="${k}" style="min-height:${k === 'meaning' || k === 'example' ? 62 : 40}px">${esc(val(k))}</textarea>
          <div class="hint" style="white-space:pre-wrap">原始：${esc(String(orig[k] || '').slice(0, 160) || '（空）')}</div>
        </div>`).join('')}
      </div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="rv-fix-save">保存修正</button>`
  });
  $('#rv-fix-save', host).addEventListener('click', async () => {
    const patch = {};
    $$('[data-fix]', host).forEach(t => { patch[t.dataset.fix] = t.value; });
    if (sug.phoneticVariants) patch.phoneticVariants = sug.phoneticVariants;
    await tbApplyFieldFix(e, patch, { status: 'fixed', source: 'manual' });
    closeModal();
    toast('已保存修正；原始 OCR 仍保留', 'ok');
    renderRoute();
  });
}

function tbMountReview(book) {
  const cache = TB_CACHE[book.id];
  if (!cache) return;
  $$('[data-rv-goto-queue]').forEach(b => b.addEventListener('click', () => {
    TB_UI.queue.type = 'cross-page-pending'; TB_UI.queue.page = 1;
    tbGo(book.id, 'queue');
  }));
  $$('[data-q-img]').forEach(async img => {
    try { const src = await TB.pageImage(img.dataset.qImg); if (src) img.src = src; } catch (e) { }
  });
  const pageByNo = (n) => (cache.pages || []).find(p => p.pageNo === +n);
  const entryById = (id) => (cache.entries || []).find(e => e.id === id);

  const contOf = (pageNo, idx) => {
    const p = pageByNo(pageNo);
    const arr = (p && p.edgeReview && p.edgeReview.parsed && p.edgeReview.parsed.continuations) || [];
    return { page: p, c: arr[+idx] };
  };

  $$('[data-rv-act]').forEach(btn => btn.addEventListener('click', async () => {
    const act = btn.dataset.rvAct;
    try {
      if (act === 'cont-attach' || act === 'cont-pick') {
        const { page, c } = contOf(btn.dataset.page, btn.dataset.idx);
        if (!c) { toast('该续接项已不存在', 'warn'); return; }
        const attachTo = async (entryId) => {
          const e = entryById(entryId);
          if (!e) { toast('词条不存在', 'bad'); return; }
          await tbAttachContinuationToEntry(e, c.text, { fromPage: c.sourcePage, column: c.column, evidence: c.evidence, source: 'gemini-edge' });
          if (page.edgeReview) {
            page.edgeReview.pending = Math.max(0, (page.edgeReview.pending || 0) - 1);
            page.edgeReview.parsed.continuations[+btn.dataset.idx].userConfirmed = true;
            await TB.savePage(page);
          }
          toast('已追加续接原文到「' + e.word + '」', 'ok');
          renderRoute();
        };
        if (act === 'cont-attach' && c.candidatePreviousWord) {
          const prevEntries = (cache.entries || []).filter(e => e.pageNo === page.edgeReview.prevPageNo && TB.normalize(e.word) === TB.normalize(c.candidatePreviousWord));
          const target = prevEntries[prevEntries.length - 1];
          if (target) { await attachTo(target.id); return; }
          toast('候选词不在上页词条中，请手动选择', 'warn');
        }
        tbPickHostEntry(cache, page.edgeReview.prevPageNo || page.pageNo, attachTo);
        return;
      }
      if (act === 'cont-keep') {
        const { page, c } = contOf(btn.dataset.page, btn.dataset.idx);
        if (!page || !c) { toast('该续接项已不存在', 'warn'); return; }
        page.continuationFragments = Array.isArray(page.continuationFragments) ? page.continuationFragments : [];
        page.continuationFragments.push({
          word: '', text: c.text, column: c.column, originalOrder: null,
          continuesFromPrevious: false, continuesToNextPage: false,
          meaning: '', definition: '', example: c.text, sourceText: c.text,
          unassigned: true, fromEdgeReview: true, evidence: c.evidence
        });
        if (page.edgeReview) {
          page.edgeReview.pending = Math.max(0, (page.edgeReview.pending || 0) - 1);
          page.edgeReview.parsed.continuations[+btn.dataset.idx].userKeptFragment = true;
        }
        await TB.savePage(page);
        toast('已保留为待编辑片段，可在上方列表中继续处理', 'ok');
        renderRoute();
        return;
      }
      if (act === 'frag-pick') {
        const page = pageByNo(btn.dataset.page);
        const idx = +btn.dataset.frag;
        if (!page) return;
        const frag = (page.continuationFragments || [])[idx];
        if (!frag) return;
        tbPickHostEntry(cache, page.pageNo, async (entryId) => {
          const e = entryById(entryId);
          if (!e) return;
          await tbAttachContinuationToEntry(e, tbFragText(frag), { fromPage: page.pageNo, column: frag.column, source: 'manual-fragment' });
          await tbReviewFragment(page, idx, 'attached', { hostEntryId: e.id });
          toast('片段已关联到「' + e.word + '」', 'ok');
          renderRoute();
        }, frag);
        return;
      }
      if (act === 'frag-independent') {
        const page = pageByNo(btn.dataset.page);
        const idx = +btn.dataset.frag;
        const frag = page && (page.continuationFragments || [])[idx];
        if (!page || !frag) return;
        await tbCreateEntryFromFragment(book, page, frag);
        await tbReviewFragment(page, idx, 'independent');
        toast('已创建独立条目（待命名、未确认）', 'ok');
        renderRoute();
        return;
      }
      if (act === 'frag-invalid') {
        const page = pageByNo(btn.dataset.page);
        const idx = +btn.dataset.frag;
        if (!page) return;
        await tbReviewFragment(page, idx, 'invalid', { note: '人工标记无效' });
        toast('已标记为无效（原文仍保留在页面记录中）', 'ok');
        renderRoute();
        return;
      }
      if (act === 'hw-entry' || act === 'hw-notentry') {
        const e = entryById(btn.dataset.entry);
        if (!e) return;
        await tbSetHeadwordVerdict(e, act === 'hw-entry' ? 'entry' : 'not-entry');
        toast(act === 'hw-entry' ? '已确认为独立词条' : '已标记为非词条（未删除）', 'ok');
        renderRoute();
        return;
      }
      if (act === 'fix-edit') {
        const e = entryById(btn.dataset.entry);
        if (e) tbOpenFieldFix(e);
        return;
      }
    } catch (err) {
      toast('操作失败：' + err.message, 'bad');
    }
  }));
}

/* ============================================================
   人工校对队列（本阶段新增）
   左：原书 PDF 页面（或跨页比对的两页原图）；右：结构化词条内容。
   全部动作写入可撤销的操作日志，绝不自动把数据标记为用户已确认。
   ============================================================ */
const TB_QUEUE_TYPES = [
  ['all', '全部', 'muted'],
  /* 第一批专项队列：59 / 3 / 52 / 20 必须能单独进入，不能混在一个「例句混合」里 */
  ['safe-split', '59 条安全拆分', 'ok'],
  ['split-residual', '3 条拆分残留', 'bad'],
  ['risky-52', '52 条不可靠', 'warn'],
  ['unsplittable-20', '20 条无法拆分', 'warn'],
  ['missing-definition', '英文释义缺失', 'info'],
  ['abnormal-meaning', '中文释义异常', 'warn'],
  ['mixed-example', '例句译文混合', 'warn'],
  ['phonetic-anomaly', '音标异常/待补录', 'warn'],
  ['phonetic-book-missing', '原书标音待补录', 'info'],
  ['phonetic-ipa-missing', '规范 IPA 待补', 'info'],
  ['missing-pos', '词性缺失', 'warn'],
  ['cross-page-pending', '跨页续接待确认', 'info'],
  ['unassigned-fragment', '未分配释义片段', 'warn'],
  ['suspect-headword', '可疑词头', 'bad']
];

function tbQueueCollect(book, cache) {
  const entries = (cache && cache.entries) || [];
  const pages = (cache && cache.pages) || [];
  const items = [];
  entries.forEach(e => {
    const sib = entries.filter(x => x.pageNo === e.pageNo);
    const iss = (tbFieldIssues(e, { siblings: sib }) || []).map(i => i.type);
    const types = [], reasons = {};
    const meaning = String(e.meaning || '').trim();
    const ph = String(e.phonetic || '').trim();
    if (!String(e.definition || '').trim()) { types.push('missing-definition'); reasons['missing-definition'] = ['englishDefinition 为空']; }
    const mReasons = [];
    if (!meaning) mReasons.push('中文释义为空');
    if (tbLatinRun(meaning) >= 4) mReasons.push('释义混入连续英文');
    if (iss.includes('example-inside-meaning')) mReasons.push('释义内嵌英文例句');
    if (iss.includes('foreign-headword-in-meaning')) mReasons.push('释义夹带其他词头');
    if (mReasons.length) { types.push('abnormal-meaning'); reasons['abnormal-meaning'] = mReasons; }
    if (iss.includes('mixed-example-translation')) {
      types.push('mixed-example');
      const s = tbStrictExampleSplit(e);
      reasons['mixed-example'] = [s.safe ? '可确定性拆分（待确认）' : (s.reason === 'risky' ? '拆分不可靠，需人工' : '无法自动拆分，需人工')];
    }
    /* 四条专项队列：59 安全拆分 / 3 残留 / 52 不可靠 / 20 无法拆分 */
    const cls = tbSplitClass(e);
    if (cls === 'safe-split') {
      types.push('safe-split');
      reasons['safe-split'] = ['确定性规则已拆分，尚未人工确认；需逐条查看前后差异'];
    } else if (cls === 'split-residual') {
      types.push('split-residual');
      reasons['split-residual'] = [e.splitResidualNote || '拆分后 example 仍含中文，需人工判定哪些内容是释义/例句/译文'];
    } else if (cls === 'risky-52') {
      types.push('risky-52');
      reasons['risky-52'] = ['中文侧仍含多个英文词，机械拆分会把下一条例句塞进译文'];
    } else if (cls === 'unsplittable-20') {
      types.push('unsplittable-20');
      reasons['unsplittable-20'] = ['结构无法自动拆分，优先人工核对'];
    }
    const pReasons = [];
    if (!ph) pReasons.push('模型音标为空');
    if (/[A-Z]/.test(ph)) pReasons.push('音标含拉丁大写字母');
    if (iss.includes('pos-in-phonetic')) pReasons.push('音标混入词性');
    if (!String(e.phoneticIPA || '').trim()) pReasons.push('规范 IPA 未取得');
    if (!String(e.phoneticOriginalBook || '').trim()) pReasons.push('原书标音待人工补录');
    if (pReasons.length) { types.push('phonetic-anomaly'); reasons['phonetic-anomaly'] = pReasons; }
    if (!String(e.phoneticOriginalBook || '').trim()) {
      types.push('phonetic-book-missing');
      reasons['phonetic-book-missing'] = ['原书标音为空，需对照原图补录；系统不推测'];
    }
    if (!String(e.phoneticIPA || '').trim()) {
      types.push('phonetic-ipa-missing');
      reasons['phonetic-ipa-missing'] = ['规范 IPA 为空（格式不可靠或模型未输出），需人工补录'];
    }
    if (!String(e.pos || '').trim()) { types.push('missing-pos'); reasons['missing-pos'] = ['词性字段为空（可能在下一页）']; }
    if (e.suspectHeadword && e.headwordVerdict !== 'entry') {
      types.push('suspect-headword');
      reasons['suspect-headword'] = ['证据：' + (e.headwordReasons || []).join('、')];
    }
    if (types.length) items.push({
      id: 'e:' + e.id, kind: 'entry', entryId: e.id, word: e.word || '',
      pageNo: e.pageNo, printedPage: e.printedPage, column: e.column,
      types, reasons, status: e.reviewAction || e.fieldFixStatus || '',
      cleanBatchId: e.cleanBatchId || '', confirmed: !!e.confirmed,
      stage: tbEntryStage(e), userVerified: !!e.userVerified,
      splitClass: cls, splitResidual: !!e.splitResidual,
      blockers: tbConfirmBlockers(e), hasSplitDiff: !!(e.cleanBatchId && e.originalFields)
    });
  });
  tbEdgePendingList(cache).forEach(x => items.push({
    id: x.id, kind: 'edge', word: x.prevTailWord || '(上页末词条)', pageNo: x.curPageNo,
    prevPageNo: x.prevPageNo, types: ['cross-page-pending'],
    reasons: { 'cross-page-pending': [x.relation, x.evidence || ''] },
    text: x.text, candidate: x.candidatePreviousWord, index: x.index,
    status: 'pending', confirmed: false
  }));
  pages.forEach(p => {
    (p.continuationFragments || []).forEach((f, i) => {
      if (!f.unassigned || f.reviewAction) return;
      items.push({
        id: 'f:' + p.pageNo + ':' + i, kind: 'fragment', word: '(无词头片段)',
        pageNo: p.pageNo, fragIndex: i, types: ['unassigned-fragment'],
        reasons: { 'unassigned-fragment': [f.column === 'left' ? '左栏' : '右栏', '原书序 ' + (f.originalOrder == null ? '?' : f.originalOrder)] },
        text: tbFragText(f), status: 'pending', confirmed: false
      });
    });
  });
  return items;
}

function tbQPageImg(cache, pageNo, label) {
  const p = (cache.pages || []).find(x => x.pageNo === +pageNo);
  if (!p) return `<div class="empty" style="padding:18px">P${pageNo} 无页面记录</div>`;
  return `<div class="card" style="background:var(--surface-2);padding:6px">
    <div class="tiny muted" style="margin-bottom:4px">${esc(label || ('PDF 第 ' + p.pageNo + ' 页'))}${p.printedPage ? ' · 书页 ' + p.printedPage : ''}</div>
    <div class="img-viewer" style="max-height:340px;overflow:auto"><img data-q-img="${esc(p.id)}" src="${safeImg(p.thumb || '')}" style="max-width:100%;object-fit:contain" alt="PDF 第 ${p.pageNo} 页"></div>
  </div>`;
}

function tbQSplitDiff(e) {
  const o = e.originalFields || {};
  const cell = (label, val) => `<div class="field"><label class="tiny muted">${esc(label)}</label><div class="small" style="white-space:pre-wrap;word-break:break-word">${esc(val || '（空）')}</div></div>`;
  return `<div class="card" style="background:var(--surface-2);padding:8px;margin:8px 0;border-left:3px solid var(--accent)">
    <div class="tiny muted" style="margin-bottom:5px">拆分前后对照 · 原始 OCR 永久保留</div>
    <div class="grid g2" style="gap:6px 12px">
      ${cell('原始 example（含译文）', o.example)}
      ${cell('原始 exampleTranslation', o.exampleTranslation)}
      ${cell('拆分后 example', e.example)}
      ${cell('拆分后 exampleTranslation', e.exampleTranslation)}
    </div>
    ${e.splitResidual ? `<div class="hint" style="color:var(--amber)">⚠️ 拆分后 example 仍含中文：${esc(e.splitResidualNote || '需人工继续拆分')}</div>` : ''}
  </div>`;
}

function tbQFields(e) {
  const pref = tbPreferredPhonetic(e);
  const row = (k, v, hint) => `<div class="field" style="margin-bottom:6px"><label class="tiny muted">${esc(k)}${hint ? ' <span class="tiny muted">· ' + esc(hint) + '</span>' : ''}</label><div class="small" style="white-space:pre-wrap;word-break:break-word">${esc(v || '（空）')}</div></div>`;
  const orig = e.originalFields || {};
  return `
    <div class="grid g2" style="gap:6px 12px">
      <div>${row('word', e.word)}${row('phonetic（模型原始值）', e.phonetic)}${row('pos', e.pos)}${row('chineseMeaning', e.meaning)}</div>
      <div>${row('englishDefinition', e.definition)}${row('example', e.example)}${row('exampleTranslation', e.exampleTranslation)}</div>
    </div>
    <div class="card" style="background:var(--surface-2);padding:8px;margin:8px 0">
      <div class="tiny muted" style="margin-bottom:5px">音标双轨 · 听写与原书核对优先原书标音</div>
      ${(() => {
        const src = e.phoneticOriginalBookSource || {};
        const bookHint = src.by === 'agent-page-image-review' ? '原图逐字核对'
          : src.by === 'manual-user' ? '用户手工录入，尚未与原图核对'
            : '未录入，需人工补录';
        const ipaHint = (e.phoneticIPASource || '来源未标') + (e.phoneticIPAStatus === 'pending' ? ' · 未验证（pending）' : '');
        return row('phoneticOriginalBook（原书）', e.phoneticOriginalBook, bookHint) +
          row('phoneticIPA（规范 IPA）', e.phoneticIPA, ipaHint) +
          row('本次优先使用', pref.value, pref.label);
      })()}
    </div>
    ${e.correctedFields ? `<div class="hint">修正前后对照：${esc(Object.keys(e.correctedFields).map(k => k + ' ' + JSON.stringify(orig[k] || '').slice(0, 40) + ' → ' + JSON.stringify(e.correctedFields[k] || '').slice(0, 40)).join('；'))}</div>` : ''}
    ${e.originalFields ? '<div class="tiny muted">原始 OCR 已快照保留（originalFields），清洗不会覆盖。</div>' : ''}
    ${e.cleanBatchId && e.originalFields ? tbQSplitDiff(e) : ''}
    ${e.crossPageContinuations && e.crossPageContinuations.length ? `<div class="hint">跨页续接 ${e.crossPageContinuations.length} 段：${esc(e.crossPageContinuations.map(c => String(c.text).slice(0, 30)).join(' / '))}</div>` : ''}
    <div class="row wrap" style="gap:5px;margin-top:6px">
      <span class="badge ${({ formal: 'ok', verified: 'info', cleaned: 'warn', invalid: 'muted' })[tbEntryStage(e)] || 'muted'}">${esc(tbStageLabel(tbEntryStage(e)))}</span>
      <span class="badge ${e.confirmed ? 'ok' : 'warn'}">${e.confirmed ? '已确认入库' : 'confirmed=false'}</span>
      ${e.suspectHeadword ? '<span class="badge bad">可疑词头</span>' : ''}
      ${e.cleanBatchId ? '<span class="badge info">62 条批量拆分 · pending</span>' : ''}
      ${e.reviewAction ? '<span class="badge info">已操作：' + esc(e.reviewAction) + '</span>' : ''}
    </div>
    ${(() => { const b = tbConfirmBlockers(e); return b.length ? `<div class="hint" style="color:var(--amber)">确认入库前还需：${esc(b.join('、'))}</div>` : '<div class="hint" style="color:var(--green)">可确认入库（仍需你点击，系统不代确认）</div>'; })()}`;
}

function tbQButtons(it) {
  if (it.kind === 'edge') return `
    <button class="btn sm" data-q-act="edge-confirm" data-q-id="${esc(it.id)}">确认并合并</button>
    <button class="btn sm ghost" data-q-act="edge-skip" data-q-id="${esc(it.id)}">暂时跳过</button>`;
  if (it.kind === 'fragment') return `
    <button class="btn sm" data-q-act="frag-link" data-q-id="${esc(it.id)}">关联相邻词条</button>
    <button class="btn sm ghost" data-q-act="frag-independent" data-q-id="${esc(it.id)}">标记独立内容</button>
    <button class="btn sm ghost" data-q-act="frag-invalid" data-q-id="${esc(it.id)}">标记无效</button>
    <button class="btn sm ghost" data-q-act="frag-skip" data-q-id="${esc(it.id)}">暂时跳过</button>`;
  const extra = [];
  if (it.hasSplitDiff) extra.push(`<button class="btn sm ghost" data-q-act="diff" data-q-id="${esc(it.id)}">查看拆分差异</button>`);
  if (it.splitClass === 'split-residual') extra.push(`<button class="btn sm primary" data-q-act="residual-edit" data-q-id="${esc(it.id)}">人工拆分残留</button>`);
  if (it.splitClass === 'risky-52' || it.splitClass === 'unsplittable-20') {
    extra.push(`<button class="btn sm ghost" data-q-act="suggest" data-q-id="${esc(it.id)}">分句候选（不自动写入）</button>`);
  }
  const confirmBtn = it.confirmed
    ? `<button class="btn sm ghost" data-q-act="unconfirm" data-q-id="${esc(it.id)}">撤回确认</button>`
    : `<button class="btn sm" data-q-act="confirm-entry" data-q-id="${esc(it.id)}" ${it.blockers && it.blockers.length ? `disabled title="${esc(it.blockers.join('、'))}"` : ''}>确认入库</button>`;
  /* 「已核对」是独立状态：看过、认可，但还没决定入正式词库 */
  const verifyBtn = !it.confirmed && !it.userVerified
    ? `<button class="btn sm ghost" data-q-act="verify-entry" data-q-id="${esc(it.id)}">标记已核对（不入库）</button>` : '';
  return `${extra.join('')}${confirmBtn}${verifyBtn}
    <button class="btn sm" data-q-act="accept" data-q-id="${esc(it.id)}">接受修正</button>
    <button class="btn sm ghost" data-q-act="edit" data-q-id="${esc(it.id)}">手动编辑</button>
    <button class="btn sm ghost" data-q-act="reocr" data-q-id="${esc(it.id)}">重新识别</button>
    <button class="btn sm ghost" data-q-act="link" data-q-id="${esc(it.id)}">关联其他词条</button>
    <button class="btn sm ghost" data-q-act="invalid" data-q-id="${esc(it.id)}">标记无效</button>
    <button class="btn sm ghost" data-q-act="skip" data-q-id="${esc(it.id)}">暂时跳过</button>
    <button class="btn sm ghost" data-q-act="undo" data-q-id="${esc(it.id)}">撤销上一步</button>`;
}

function tbRenderQueue(book, cache) {
  const D = tbQueueCollect(book, cache);
  const counts = {};
  TB_QUEUE_TYPES.forEach(([k]) => { counts[k] = k === 'all' ? D.length : D.filter(x => x.types.includes(k)).length; });
  const ui = TB_UI.queue;
  if (ui.type !== 'all' && counts[ui.type] === 0) ui.type = 'all';
  let list = ui.type === 'all' ? D : D.filter(x => x.types.includes(ui.type));
  if (ui.q) {
    const q = ui.q.toLowerCase();
    list = list.filter(x => (x.word || '').toLowerCase().includes(q) || String(x.text || '').toLowerCase().includes(q) || String(x.pageNo).includes(q));
  }
  const per = ui.perPage, total = list.length, pages = Math.max(1, Math.ceil(total / per));
  if (ui.page > pages) ui.page = pages;
  const slice = list.slice((ui.page - 1) * per, ui.page * per);
  const batches = window.__TB_CLEAN_BATCHES || book.cleanBatches || [];

  const S = tbProofreadStats(book, cache);
  return `
  <div class="grid g4" style="margin-bottom:14px">
    ${statCard('待确认单词', S.pendingWord, '尚未人工核对，全部 pending', { icon: 'clipboard' })}
    ${statCard('59 条安全拆分', counts['safe-split'], '需逐条查看差异后确认', { icon: 'link' })}
    ${statCard('3 条拆分残留', counts['split-residual'], '未清干净前禁止入库', { icon: 'alert' })}
    ${statCard('跨页 / 未分配', S.crossPagePending + ' / ' + S.unassignedFragments, '确认后才合并，原文保留', { icon: 'file' })}
  </div>
  <div class="card" style="margin-bottom:12px;background:var(--surface-2)">
    <div class="row wrap" style="gap:8px;padding:4px 2px">
      <span class="small">状态：OCR 候选 <b>${S.stageCount.ocr}</b> · 自动清洗 <b>${S.stageCount.cleaned}</b> · 人工已核对 <b>${S.stageCount.verified}</b> · 正式词库 <b>${S.stageCount.formal}</b> · 无效 <b>${S.stageCount.invalid}</b></span>
      <span class="spacer"></span>
      <button class="btn sm" data-q-act="goto-progress">查看校对总览与正式词库</button>
    </div>
  </div>

  <div class="card" style="margin-bottom:12px">
    <div class="card-h"><h3>按问题类型过滤</h3><span class="small muted">点击切换；同一条目可能命中多类</span></div>
    <div class="card-b">
      <div class="row wrap" style="gap:6px">
        ${TB_QUEUE_TYPES.map(([k, label]) => `<button class="btn sm ${ui.type === k ? 'primary' : 'ghost'}" data-q-type="${k}">${esc(label)} <b>${counts[k]}</b></button>`).join('')}
      </div>
      <div class="row" style="gap:8px;margin-top:10px">
        <input class="input" id="q-search" placeholder="按单词 / 页码 / 片段内容搜索" value="${esc(ui.q)}" style="max-width:340px">
        <button class="btn sm" data-q-act="search">搜索</button>
        <span class="spacer"></span>
        <span class="tiny muted">第 ${ui.page} / ${pages} 页 · 共 ${total} 条</span>
        <button class="btn sm ghost" data-q-act="prev" ${ui.page <= 1 ? 'disabled' : ''}>上一页</button>
        <button class="btn sm ghost" data-q-act="next" ${ui.page >= pages ? 'disabled' : ''}>下一页</button>
      </div>
    </div>
  </div>

  <div class="card" style="margin-bottom:12px">
    <div class="card-h"><h3>批量清洗的撤销与恢复</h3><span class="small muted">所有批量操作都可回退，原始 OCR 永不丢失</span></div>
    <div class="card-b">
      ${batches.length ? batches.map(b => `<div class="row wrap" style="gap:8px;border-top:1px solid var(--line);padding:8px 0">
        <b>${esc(b.batchId)}</b><span class="tiny muted">${esc(b.kind)} · 已应用 ${b.applied} 条 · 状态 ${esc(b.status)}</span>
        <span class="spacer"></span>
        <button class="btn sm ghost" data-q-act="batch-undo" data-q-batch="${esc(b.batchId)}" ${b.status === 'undone' ? 'disabled' : ''}>撤销整批</button>
        <button class="btn sm ghost" data-q-act="batch-redo" data-q-batch="${esc(b.batchId)}" ${b.status !== 'undone' ? 'disabled' : ''}>恢复整批</button>
      </div>`).join('') : '<div class="small muted">暂无清洗批次记录。</div>'}
      <div class="hint" style="margin-top:8px">单条操作可用每张卡片上的「撤销上一步」回退；操作日志可在此查看：<button class="btn sm ghost" data-q-act="log">查看操作日志</button></div>
    </div>
  </div>

  <div class="card" style="margin-bottom:12px">
    <div class="card-h"><h3>特殊词条：awake（p23）</h3><span class="badge bad">确认前不入正式词库</span></div>
    <div class="card-b">
      ${(() => {
        const a = (cache.entries || []).find(e => e.word === 'awake' && e.pageNo === 23);
        if (!a) return '<div class="small muted">未找到该条可疑词头。</div>';
        return `<div class="grid g2" style="gap:12px">
          <div>${tbQPageImg(cache, 23, 'PDF 第 23 页 · 原图供人工判断')}</div>
          <div><div class="hint">保持 <b>suspectHeadword=true</b>；系统只标记、不删除、不自动并入正式词库。请对照左侧原图判断它是否为独立词条。</div>
            ${tbQFields(a)}
            <div class="row wrap" style="gap:6px;margin-top:8px">
              <button class="btn sm" data-q-act="awake-entry" data-q-id="e:${esc(a.id)}">确认是独立词条</button>
              <button class="btn sm ghost" data-q-act="awake-notentry" data-q-id="e:${esc(a.id)}">标记为非词条（不删除）</button>
            </div></div>
        </div>`;
      })()}
    </div>
  </div>

  ${slice.length ? slice.map(it => `
  <div class="card" style="margin-bottom:12px" data-q-card="${esc(it.id)}">
    <div class="card-h"><h3>${esc(it.word || it.id)}</h3>
      <span class="small muted">${it.kind === 'edge' ? 'P' + it.prevPageNo + ' → P' + it.pageNo + ' 跨页比对' : 'PDF 第 ' + it.pageNo + ' 页'} · ${esc(it.status || 'pending')}</span>
      <span class="spacer"></span>${it.types.map(t => `<span class="badge muted">${esc((TB_QUEUE_TYPES.find(x => x[0] === t) || [t, t])[1])}</span>`).join('')}
    </div>
    <div class="card-b">
      <div class="grid g2" style="gap:12px">
        <div>${it.kind === 'edge'
          ? `<div class="row" style="gap:8px;align-items:flex-start">${tbQPageImg(cache, it.prevPageNo, '上页 P' + it.prevPageNo)}${tbQPageImg(cache, it.pageNo, '下页 P' + it.pageNo)}</div>`
          : tbQPageImg(cache, it.pageNo, '原书页面 · 可直接核对')}</div>
        <div>
          ${it.kind === 'entry' ? (() => { const e = (cache.entries || []).find(x => x.id === it.entryId); return e ? tbQFields(e) : '<div class="small muted">词条不存在</div>'; })()
            : `<div class="card" style="background:var(--surface-2);padding:8px">
                <div class="tiny muted">${it.kind === 'edge' ? '识别出的续文 / 候选词 / 依据' : '未分配片段原文'}</div>
                <div class="small" style="white-space:pre-wrap;margin-top:6px">${esc(it.text || '（空）')}</div>
                ${it.kind === 'edge' ? `<div class="tiny muted" style="margin-top:6px">候选上页词条：<b>${esc(it.candidate || '（无）')}</b> · 上页末词条：<b>${esc(it.word)}</b> · relation=${esc((it.reasons['cross-page-pending'] || [])[0] || '')}</div>` : ''}
              </div><div class="hint" style="margin-top:8px">${esc((it.reasons[it.types[0]] || []).join(' · '))}</div>`}
          <div class="row wrap" style="gap:5px;margin-top:10px">${tbQButtons(it)}</div>
        </div>
      </div>
    </div>
  </div>`).join('') : '<div class="card pad"><div class="empty">当前过滤条件下没有待校对条目。</div></div>'}

  <div class="hint" style="margin-top:12px">「接受修正」仅记录人工接受，<b>不会</b>把词条标记为 confirmed；正式入库需在「词条校对」页单独确认。所有动作保留修改前后差异，可撤销。</div>`;
}

/* ---------------- 校对总览与正式词库 ---------------- */
function tbRenderProgress(book, cache) {
  const S = tbProofreadStats(book, cache);
  const entries = cache.entries || [];
  const lessons = TB.lessons(book);
  const ui = TB_UI.progress || (TB_UI.progress = { lesson: '', stage: 'all' });
  const safe = tbSafeSplitEntries(entries);
  const residual = tbResidualEntries(entries);
  const risky = tbRiskyEntries(entries);
  const unsplit = tbUnsplittableEntries(entries);
  const viewed = safe.filter(e => TB_UI.queue.viewed.has(e.id)).length;
  const canBatch = safe.length > 0 && viewed === safe.length;
  /* 可入库数 = 通过硬闸门的条数。awake 未判词头，会被明确跳过，不能写成「确认 59 条」。 */
  const eligible = safe.filter(e => tbConfirmBlockers(e).length === 0).length;
  const skippedByGate = safe.length - eligible;
  const filtered = entries.filter(e => (!ui.lesson || e.lessonId === ui.lesson) && (ui.stage === 'all' || tbEntryStage(e) === ui.stage));
  const shown = filtered.slice(0, 60);

  const goBtn = (type, label) => `<button class="btn sm ghost" data-prog-act="goto-queue" data-type="${esc(type)}">${esc(label)}</button>`;

  return `
  <div class="card pad" style="margin-bottom:14px">
    <div class="row wrap" style="gap:10px">
      <div><b>整本教材核对进度</b><div class="small muted">${esc(book.title)} · ${entries.length} 条词条</div></div>
      <span class="spacer"></span>
      <span class="badge muted">OCR 成功 ≠ 已清洗 ≠ 已核对 ≠ 已入库</span>
    </div>
    <div class="hint" style="margin-top:8px">四种状态分开统计，<b>自动核对只验字段格式与页码，不等于你逐条确认</b>；确认入库仍必须人工点击。</div>
  </div>

  <div class="grid g4" style="margin-bottom:14px">
    ${statCard('待人工核对', S.pendingWord, `原图核对 ${S.pageVerified} · 自动核对 ${S.autoChecked}（只验字段与页码）`, { icon: 'clipboard' })}
    ${statCard('待确认例句', S.pendingExample, '已识别例句、尚未人工核对', { icon: 'file' })}
    ${statCard('待确认中文翻译', S.pendingTranslation, '已识别译文、尚未人工核对', { icon: 'file' })}
    ${statCard('待确认音标', S.pendingPhonetic, '原书标音缺失或 IPA 缺失', { icon: 'headphones' })}
  </div>
  <div class="grid g4" style="margin-bottom:14px">
    ${statCard('待确认词性', S.pendingPos, '词性字段为空', { icon: 'clipboard' })}
    ${statCard('待确认跨页片段', S.crossPagePending, '边缘复核结论未合并', { icon: 'link' })}
    ${statCard('待确认未分配片段', S.unassignedFragments, '原文保留，不猜归属', { icon: 'file' })}
    ${statCard('可疑词头', S.suspectHeadwords, '确认前不入正式词库', { icon: 'alert' })}
  </div>

  <div class="card" style="margin-bottom:14px">
    <div class="card-h"><h3>数据状态分布</h3><span class="small muted">同一批数据必须能看出「走到哪一步」</span></div>
    <div class="card-b">
      <div class="grid g4" style="gap:8px">
        ${TB_STAGES.map(([k, label]) => `<div class="card" data-stage-card="${k}" data-stage-count="${S.stageCount[k]}" style="background:var(--surface-2);padding:10px">
          <div class="tiny muted">${esc(label)}</div>
          <div style="font-size:22px;font-weight:700">${S.stageCount[k]}</div>
          <div class="tiny muted">${k === 'ocr' ? '只有模型识别结果' : k === 'cleaned' ? '拆分/修正过，待人工' : k === 'verified' ? '人工核对过字段' : k === 'formal' ? '已确认并合并主档' : '只排除正式词库，原文保留'}</div>
        </div>`).join('')}
      </div>
      <div class="hint" style="margin-top:8px">正式词库 = ${S.confirmed} 条；人工核对 = ${S.humanVerified} 条；原图核对 = ${S.pageVerified} 条；自动核对 = ${S.autoChecked} 条。<b>原图核对 = 已按页对照扫描图；自动核对只验字段格式与页码，不替你看义项。</b></div>
    </div>
  </div>

  <div class="card" style="margin-bottom:14px">
    <div class="card-h"><h3>59 条安全拆分 · 优先逐条确认</h3><span class="badge ${canBatch ? 'ok' : 'warn'}">已查看 ${viewed} / ${safe.length}</span></div>
    <div class="card-b">
      <div class="hint">每条都能查看「原始 example / 原始译文 / 拆分后 example / 拆分后译文」与原书页面。批量确认<b>必须先把 ${safe.length} 条差异全部打开过</b>，不是默认全部正确。</div>
      <div class="row wrap" style="gap:8px;margin-top:8px">
        ${goBtn('safe-split', '进入 59 条专项队列')}
        <button class="btn sm ${canBatch ? 'primary' : 'ghost'}" data-prog-act="batch-confirm-safe" ${canBatch ? '' : 'disabled'} title="${canBatch ? `将写入 ${eligible} 条；${skippedByGate} 条因闸门（如 awake 未判词头）会跳过` : '请先在专项队列中查看全部差异'}">批量确认可入库 ${eligible} 条${skippedByGate ? `（${skippedByGate} 条待判词头）` : ''}</button>
        <span class="spacer"></span><span class="tiny muted">状态：全部 pending；原始 OCR 已快照</span>
      </div>
      ${safe.length ? `<div class="stack" style="gap:5px;margin-top:10px">${safe.slice(0, 6).map(e => `<div class="row wrap" style="gap:6px;border-top:1px solid var(--line);padding:5px 0">
        <b class="en">${esc(e.word)}</b><span class="tiny muted">P${e.pageNo}</span>
        <span class="badge muted">${esc(tbStageLabel(tbEntryStage(e)))}</span>
        <span class="spacer"></span>${goBtn('safe-split', '去核对')}
      </div>`).join('')}${safe.length > 6 ? `<div class="tiny muted">… 其余 ${safe.length - 6} 条在专项队列中</div>` : ''}</div>` : '<div class="small muted" style="margin-top:8px">没有安全拆分条目。</div>'}
    </div>
  </div>

  <div class="card" style="margin-bottom:14px;border-color:color-mix(in srgb,var(--red) 30%,var(--border))">
    <div class="card-h"><h3>3 条拆分残留 · 必须人工判定</h3><span class="badge bad">splitResidual=true</span></div>
    <div class="card-b">
      <div class="hint">原书把「中文义项 + 英文例句 + 中文译文」连成一段且以中文开头。请对照原图，把内容分别放进释义 / 例句 / 译文；<b>没清干净前不允许确认入库</b>。</div>
      <div class="stack" style="gap:8px;margin-top:8px">
        ${residual.length ? residual.map(e => `<div class="card" style="background:var(--surface-2);padding:8px">
          <div class="row wrap" style="gap:6px"><b class="en">${esc(e.word)}</b><span class="tiny muted">P${e.pageNo}${e.printedPage ? ' · 书页 ' + e.printedPage : ''}</span><span class="spacer"></span>
            <button class="btn sm primary" data-prog-act="residual-edit" data-id="${esc(e.id)}">人工拆分残留</button></div>
          <div class="small" style="white-space:pre-wrap;margin-top:6px;max-height:90px;overflow:auto">${esc(e.example || '')}</div>
        </div>`).join('') : '<div class="small muted">没有拆分残留。</div>'}
      </div>
    </div>
  </div>

  <div class="grid g2" style="margin-bottom:14px">
    <div class="card">
      <div class="card-h"><h3>52 条不可靠（多条例句混排）</h3><span class="badge warn">不自动写入</span></div>
      <div class="card-b">
        <div class="hint">可以用本地规则或 AI 提出分句与译文对应<b>建议</b>，但只显示、不落库；不确定的分段不写。原始内容完整保留。</div>
        <div class="row wrap" style="gap:6px;margin-top:8px">${goBtn('risky-52', '进入 52 条队列')}<span class="tiny muted">共 ${risky.length} 条</span></div>
      </div>
    </div>
    <div class="card">
      <div class="card-h"><h3>20 条复杂记录 · 优先人工</h3><span class="badge warn">结构不固定</span></div>
      <div class="card-b">
        <div class="hint">没有可靠的分句结构，优先对照原书人工核对；系统不猜、不补写译文。</div>
        <div class="row wrap" style="gap:6px;margin-top:8px">${goBtn('unsplittable-20', '进入 20 条队列')}<span class="tiny muted">共 ${unsplit.length} 条</span></div>
      </div>
    </div>
  </div>

  <div class="grid g2" style="margin-bottom:14px">
    <div class="card">
      <div class="card-h"><h3>音标双轨制</h3><span class="badge info">两轨独立</span></div>
      <div class="card-b">
        <div class="small">原书标音已登记 <b>${S.bookOriginalRecorded}</b> 条（只来自原图核对，后续导入不覆盖）；规范 IPA 已取得 <b>${S.total - S.ipaEmpty}</b> 条，留空 <b>${S.ipaEmpty}</b> 条；IPA 状态 pending <b>${S.ipaUnverified}</b> 条。</div>
        <div class="row wrap" style="gap:6px;margin-top:8px">${goBtn('phonetic-book-missing', '补录原书标音')}${goBtn('phonetic-ipa-missing', '处理 IPA 缺失')}</div>
        <div class="hint" style="margin-top:6px">IPA 只做格式校验与来源标记，<b>不会覆盖原书标音</b>，也不做任何转写推测。</div>
      </div>
    </div>
    <div class="card">
      <div class="card-h"><h3>跨页 / 未分配 / 可疑词头</h3><span class="badge info">确认后才合并</span></div>
      <div class="card-b">
        <div class="small">跨页待确认 <b>${S.crossPagePending}</b> 条；未分配片段 <b>${S.unassignedFragments}</b> 条；可疑词头 <b>${S.suspectHeadwords}</b> 条（awake）。</div>
        <div class="row wrap" style="gap:6px;margin-top:8px">${goBtn('cross-page-pending', '跨页待确认')}${goBtn('unassigned-fragment', '未分配片段')}${goBtn('suspect-headword', '可疑词头')}</div>
        <div class="hint" style="margin-top:6px">标记无效只排除正式学习词库，<b>不删除原始 OCR 数据</b>。</div>
      </div>
    </div>
  </div>

  <div class="card">
    <div class="card-h"><h3>候选池与正式词库</h3><span class="small muted">按 Lesson 与确认状态筛选</span></div>
    <div class="card-b">
      <div class="row wrap" style="gap:8px">
        <select class="select" data-prog-book style="max-width:240px" title="按教材筛选：切换后查看另一本教材的校对进度">
          ${STATE.textbooks.map(b => `<option value="${b.id}" ${b.id === book.id ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}
        </select>
        <select class="select" data-prog-sel="lesson" style="max-width:200px"><option value="">全部 Lesson</option>${lessons.map(l => `<option value="${l.id}" ${ui.lesson === l.id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select>
        <select class="select" data-prog-sel="stage" style="max-width:200px">
          <option value="all" ${ui.stage === 'all' ? 'selected' : ''}>全部状态</option>
          ${TB_STAGES.map(([k, label]) => `<option value="${k}" ${ui.stage === k ? 'selected' : ''}>${esc(label)}</option>`).join('')}
        </select>
        <span class="spacer"></span><span class="tiny muted">筛选结果 ${filtered.length} 条（最多显示 60）</span>
      </div>
      ${shown.length ? `<div class="table-wrap" style="margin-top:10px"><table class="table"><thead><tr><th>单词</th><th>PDF</th><th>Lesson</th><th>状态</th><th>操作</th></tr></thead><tbody>
        ${shown.map(e => `<tr><td class="en"><b>${esc(e.word)}</b></td><td>${e.pageNo}${e.printedPage ? ' / 书页 ' + e.printedPage : ''}</td><td class="small">${esc(e.lessonTitle || '')}</td>
          <td><span class="badge ${({ formal: 'ok', verified: 'info', cleaned: 'warn', invalid: 'muted' })[tbEntryStage(e)] || 'muted'}">${esc(tbStageLabel(tbEntryStage(e)))}</span></td>
          <td>${e.confirmed
            ? `<button class="btn sm ghost" data-prog-act="unconfirm" data-id="${esc(e.id)}">撤回确认</button>`
            : `${e.userVerified ? '<span class="badge info">已核对</span> ' : `<button class="btn sm ghost" data-prog-act="verify-entry" data-id="${esc(e.id)}">标记已核对</button> `}<button class="btn sm" data-prog-act="confirm-entry" data-id="${esc(e.id)}" ${tbConfirmBlockers(e).length ? `disabled title="${esc(tbConfirmBlockers(e).join('、'))}"` : ''}>确认入库</button>`}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="empty" style="padding:24px">${ui.stage === 'formal' ? '还没有正式词条：需要你先在队列里逐条核对并确认。' : '当前筛选没有数据。'}</div>`}
      <div class="hint" style="margin-top:8px">筛选只影响展示，不会改动数据；正式词条仍保留 originalFields、修改记录、教材来源、Lesson、PDF 页码、原书页码与原书顺序。</div>
    </div>
  </div>`;
}

function tbOpenResidualEditor(book, e) {
  const cache = TB_CACHE[book.id] || { pages: [] };
  const orig = e.originalFields || {};
  const host = openModal({
    title: '人工拆分残留：' + e.word, wide: true,
    body: `<div class="grid" style="grid-template-columns:minmax(0,0.85fr) minmax(0,1.15fr);align-items:start">
      <div>${tbQPageImg(cache, e.pageNo, '原书页面 · 请对照')}</div>
      <div>
        <div class="hint">请判断：哪些内容是<b>中文释义</b>，哪些是<b>英文例句</b>，哪些是<b>中文译文</b>。不要补写原书没有的内容。</div>
        <div class="field"><label class="tiny muted">原始段落（只读，永久保留）</label><div class="small" style="white-space:pre-wrap;max-height:120px;overflow:auto">${esc(orig.example || e.example || '')}</div></div>
        <div class="field"><label>中文释义（meaning）</label><textarea class="textarea" data-res="meaning" style="min-height:60px">${esc(e.meaning || '')}</textarea></div>
        <div class="field"><label>英文例句（example，不能含中文）</label><textarea class="textarea" data-res="example" style="min-height:80px">${esc(e.example || '')}</textarea></div>
        <div class="field"><label>中文译文（exampleTranslation）</label><textarea class="textarea" data-res="exampleTranslation" style="min-height:60px">${esc(e.exampleTranslation || '')}</textarea></div>
        <label class="check"><input type="checkbox" id="res-done"><span>我已对照原图完成拆分（仍<b>不会</b>自动确认入库）</span></label>
        <div class="hint" style="color:var(--amber)">保存后若 example 仍含中文，splitResidual 会继续保持 true，并阻止确认入库。</div>
      </div>
    </div>`,
    footer: '<button class="btn" data-modal-close>取消</button><button class="btn primary" id="res-save">保存（可撤销）</button>'
  });
  $('#res-save', host).addEventListener('click', async () => {
    if (!($('#res-done', host) || {}).checked) { toast('请先勾选「我已对照原图完成拆分」', 'warn'); return; }
    const patch = {};
    $$('[data-res]', host).forEach(t => { patch[t.dataset.res] = t.value; });
    try {
      await tbReviewActionApply(book, e, 'edit', { patch, note: '拆分残留人工处理' });
      const fresh = (await TB.entries(book.id, true)).find(x => x.id === e.id);
      closeModal();
      if (fresh && fresh.splitResidual) toast('已保存，但 example 仍含中文，仍不能确认入库', 'warn', 5000);
      else toast('已保存人工拆分，仍需你在正式词库中单独确认', 'ok');
      renderRoute();
    } catch (err) { toast('保存失败：' + err.message, 'bad'); }
  });
}

function tbOpenSplitSuggestion(book, e) {
  const s = tbSplitSuggestion(e, { ai: false });
  const host = openModal({
    title: '分句候选（需你确认后才写入）：' + e.word, wide: true,
    body: `<div class="hint">来源：<b>${esc(s.label)}</b>。这只是候选，<b>没有写入任何数据</b>；请对照原书逐条判断后再决定。</div>
      ${!KeyStore.get('gemini') ? '<div class="hint" style="color:var(--amber);margin-top:6px">未配置 Gemini API：本轮只提供本地规则候选，未调用 AI。</div>' : ''}
      <div class="table-wrap" style="margin-top:10px"><table class="table"><thead><tr><th>#</th><th>英文候选</th><th>中文候选</th><th>可靠性</th></tr></thead><tbody>
      ${s.pairs.map(p => `<tr><td>${p.i + 1}</td><td class="en">${esc(p.en || '（空）')}</td><td>${esc(p.zh || '（空）')}</td>
        <td>${p.uncertain ? `<span class="badge warn">不确定</span><div class="tiny muted">${esc(p.note || '')}</div>` : '<span class="badge ok">规则可切分</span>'}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="hint" style="margin-top:8px">${esc(s.note)}</div>`,
    footer: `<button class="btn" data-modal-close>关闭</button><button class="btn primary" id="sug-apply" ${s.canApply ? '' : 'disabled title="存在不确定分段，禁止自动写入"'}>采用建议并写入（可撤销）</button>`
  });
  const btn = $('#sug-apply', host);
  if (btn) btn.addEventListener('click', async () => {
    if (!await confirmDialog('将把上面的候选写入 example / exampleTranslation（可撤销），但不会确认入库。继续？', { okText: '写入候选' })) return;
    await tbReviewActionApply(book, e, 'edit', {
      patch: { example: s.pairs.map(p => p.en).join(' // '), exampleTranslation: s.pairs.map(p => p.zh).join(' // ') },
      note: '采用本地分句候选（用户确认写入，未确认入库）'
    });
    closeModal(); toast('已写入候选，仍需人工核对与确认', 'ok'); renderRoute();
  });
}

function tbMountProgress(book) {
  $$('[data-prog-sel]').forEach(sel => sel.addEventListener('change', () => {
    TB_UI.progress[sel.dataset.progSel] = sel.value; renderRoute();
  }));
  const bookSel = $('[data-prog-book]');
  if (bookSel) bookSel.addEventListener('change', () => tbGo(bookSel.value, 'progress'));
  const cache = TB_CACHE[book.id];
  $$('[data-prog-act]').forEach(btn => btn.addEventListener('click', async () => {
    if (window.__TB_PROGRESS_BUSY) { toast('正在处理上一步，请稍候', 'warn'); return; }
    const act = btn.dataset.progAct;
    try {
      window.__TB_PROGRESS_BUSY = true; btn.disabled = true;
      if (act === 'goto-queue') {
        TB_UI.queue.type = btn.dataset.type || 'all'; TB_UI.queue.page = 1;
        tbGo(book.id, 'queue'); return;
      }
      const e = (cache.entries || []).find(x => x.id === btn.dataset.id);
      if (act === 'residual-edit') { if (e) tbOpenResidualEditor(book, e); return; }
      if (act === 'confirm-entry') {
        if (!e) return;
        const b = tbConfirmBlockers(e);
        if (b.length) { toast('不能确认：' + b.join('、'), 'warn', 5000); return; }
        if (!await confirmDialog(`确认「${e.word}」进入正式学习词库？原始 OCR 与修改记录都会保留，可撤销。`, { okText: '确认入库' })) return;
        await tbConfirmEntry(book, e, { note: '校对总览页用户确认' });
        toast('已确认入库（可在操作日志中撤销）', 'ok'); renderRoute(); return;
      }
      if (act === 'unconfirm') {
        if (!e) return;
        if (!await confirmDialog(`撤回「${e.word}」的正式词库确认？`, { okText: '撤回确认' })) return;
        await tbUnconfirmEntry(book, e, { note: '校对总览页用户撤回' });
        toast('已撤回确认，原始数据保留', 'ok'); renderRoute(); return;
      }
      if (act === 'verify-entry') {
        if (!e) return;
        await tbMarkEntryVerified(book, e, { note: '校对总览页：标记已核对（不入库）' });
        toast('已标记为人工核对，仍未进入正式词库', 'ok'); renderRoute(); return;
      }
      if (act === 'batch-confirm-safe') {
        const safe = tbSafeSplitEntries(cache.entries || []);
        const viewed = safe.filter(x => TB_UI.queue.viewed.has(x.id)).length;
        if (viewed !== safe.length) { toast('请先查看全部 ' + safe.length + ' 条差异', 'warn'); return; }
        const eligible = safe.filter(x => tbConfirmBlockers(x).length === 0);
        const gated = safe.filter(x => tbConfirmBlockers(x).length > 0);
        if (!eligible.length) { toast('当前没有可入库条目，请先处理闸门项', 'warn'); return; }
        if (!await confirmDialog(`将确认 ${eligible.length} 条进入正式词库（可整批撤销）。`
          + (gated.length ? `另有 ${gated.length} 条会跳过：${gated.map(x => x.word + '（' + tbConfirmBlockers(x)[0] + '）').join('、')}。` : '')
          + '确认你已逐条看过差异？', { okText: '确认这 ' + eligible.length + ' 条' })) return;
        let ok = 0; const failed = [];
        for (const x of eligible) {
          try { await tbConfirmEntry(book, x, { note: '59 条安全拆分批量确认（用户已逐条查看）' }); ok++; }
          catch (err) { failed.push(x.word + ': ' + err.message); }
        }
        toast(`已确认 ${ok} 条` + (gated.length ? `，跳过 ${gated.length} 条闸门项` : '') +
          (failed.length ? `，${failed.length} 条失败：${failed[0]}` : ''), failed.length ? 'warn' : 'ok', 6000);
        renderRoute(); return;
      }
    } catch (err) { toast('操作失败：' + err.message, 'bad'); }
    finally { window.__TB_PROGRESS_BUSY = false; btn.disabled = false; }
  }));
}

function tbOpenQueueEdit(book, e) {
  /* 7 个原始字段 + 音标双轨两栏：原书标音与规范 IPA 分开编辑，互不覆盖 */
  const fields = ['word', 'phonetic', 'pos', 'meaning', 'definition', 'example', 'exampleTranslation',
    'phoneticOriginalBook', 'phoneticIPA'];
  const orig = e.originalFields || {};
  const host = openModal({
    title: '手动编辑：' + e.word, wide: true,
    body: `<div class="hint">原始 OCR 已永久保留，本编辑会写入可撤销的操作日志。</div>
      <div class="form-grid" style="margin-top:10px">
      ${fields.map(k => `<div class="field"><label>${k}</label><textarea class="textarea" data-q-edit="${k}" style="min-height:${k === 'meaning' || k === 'example' ? 60 : 36}px">${esc(e[k] == null ? '' : e[k])}</textarea><div class="hint">原始：${esc(String(orig[k] || '').slice(0, 120) || '（空）')}</div></div>`).join('')}
      </div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="q-edit-save">保存（可撤销）</button>`
  });
  $('#q-edit-save', host).addEventListener('click', async () => {
    const patch = {};
    $$('[data-q-edit]', host).forEach(t => { patch[t.dataset.qEdit] = t.value; });
    try {
      await tbReviewActionApply(book, e, 'edit', { patch, note: '人工校对队列手动编辑' });
      closeModal(); toast('已保存编辑，操作可撤销', 'ok'); renderRoute();
    } catch (err) { toast('保存失败：' + err.message, 'bad'); }
  });
}

function tbMountQueue(book) {
  const cache = TB_CACHE[book.id];
  if (!cache) return;
  /* 只加载一次批次列表，不做 renderRoute —— 否则会形成「加载→重渲染→再加载」的死循环，
     让按钮的事件绑定落在被替换掉的旧 DOM 上。 */
  tbCleanBatches(book.id).then(bs => { window.__TB_CLEAN_BATCHES = bs; }).catch(() => { });
  // 异步补上原始页面大图（优先显示 IndexedDB 内的原图，而非缩略图）
  $$('[data-q-img]').forEach(async img => {
    try {
      const src = await TB.pageImage(img.dataset.qImg);
      if (src) img.src = src;
    } catch (e) { }
  });

  $$('[data-q-type]').forEach(b => b.addEventListener('click', () => {
    TB_UI.queue.type = b.dataset.qType; TB_UI.queue.page = 1; renderRoute();
  }));

  const items = tbQueueCollect(book, cache);
  const find = id => items.find(x => x.id === id);
  const entryOf = id => (cache.entries || []).find(x => 'e:' + x.id === id);
  const pageOf = n => (cache.pages || []).find(p => p.pageNo === +n);
  const refresh = () => renderRoute();

  $$('[data-q-act]').forEach(btn => btn.addEventListener('click', async () => {
    if (window.__TB_QUEUE_BUSY) { toast('正在处理上一步操作，请稍候', 'warn'); return; }
    const act = btn.dataset.qAct, id = btn.dataset.qId, it = id ? find(id) : null;
    try {
      window.__TB_QUEUE_BUSY = true;
      btn.disabled = true;
      if (act === 'search') {
        TB_UI.queue.q = ($('#q-search') || {}).value || ''; TB_UI.queue.page = 1; refresh(); return;
      }
      if (act === 'prev' || act === 'next') {
        TB_UI.queue.page += act === 'next' ? 1 : -1; refresh(); return;
      }
      if (act === 'goto-progress') { tbGo(book.id, 'progress'); return; }
      if (act === 'log') {
        const logs = await tbReviewActions(book.id);
        const host = openModal({
          title: '人工校对操作日志（可撤销）',
          body: logs.length ? `<div class="stack" style="gap:6px">${logs.slice().reverse().map(l => `<div class="row wrap" style="gap:6px;border-top:1px solid var(--line);padding:6px 0">
            <span class="tiny muted">${new Date(l.at).toLocaleString()}</span><b>${esc(l.word || '')}</b>
            <span class="badge ${l.undone ? 'muted' : 'info'}">${esc(l.action)}${l.undone ? ' · 已撤销' : ''}</span>
            <span class="spacer"></span>
            ${l.undone ? '' : `<button class="btn sm ghost" data-q-log-undo="${esc(l.actionId)}">撤销</button>`}
          </div>`).join('')}</div>` : '<div class="small muted">暂无操作记录。</div>',
          footer: '<button class="btn" data-modal-close>关闭</button>'
        });
        $$('[data-q-log-undo]', host).forEach(x => x.addEventListener('click', async () => {
          await tbReviewActionUndo(x.dataset.qLogUndo); closeModal(); toast('已撤销该操作', 'ok'); refresh();
        }));
        return;
      }
      if (act === 'batch-undo' || act === 'batch-redo') {
        const bid = btn.dataset.qBatch;
        const r = act === 'batch-undo' ? await tbCleanBatchUndo(bid) : await tbCleanBatchRedo(bid);
        toast((act === 'batch-undo' ? '已撤销' : '已恢复') + '整批清洗（' + (r.restored || r.applied || 0) + ' 条）', 'ok');
        window.__TB_CLEAN_BATCHES = await tbCleanBatches(book.id); refresh(); return;
      }
      if (!it) { toast('条目已变化，请刷新', 'warn'); return; }

      if (it.kind === 'entry') {
        const e = entryOf(id);
        if (!e) { toast('词条不存在', 'bad'); return; }
        if (act === 'diff') {
          TB_UI.queue.viewed.add(e.id);
          openModal({
            title: '拆分前后对照：' + e.word, wide: true,
            body: tbQFields(e) + tbQSplitDiff(e),
            footer: '<button class="btn" data-modal-close>我已看过，关闭</button>'
          });
          return;
        }
        if (act === 'residual-edit') { tbOpenResidualEditor(book, e); return; }
        if (act === 'suggest') { tbOpenSplitSuggestion(book, e); return; }
        if (act === 'confirm-entry') {
          const b = tbConfirmBlockers(e);
          if (b.length) { toast('不能确认：' + b.join('、'), 'warn', 5000); return; }
          if (!await confirmDialog(`确认「${e.word}」进入正式学习词库？原始 OCR 与修改记录都会保留，可撤销。`, { okText: '确认入库' })) return;
          await tbConfirmEntry(book, e, { note: '人工校对队列用户确认' });
          toast('已确认入库（可撤销）', 'ok'); refresh(); return;
        }
        if (act === 'unconfirm') {
          if (!await confirmDialog(`撤回「${e.word}」的正式词库确认？`, { okText: '撤回确认' })) return;
          await tbUnconfirmEntry(book, e, { note: '人工校对队列用户撤回' });
          toast('已撤回确认，原始数据保留', 'ok'); refresh(); return;
        }
        if (act === 'verify-entry') {
          await tbMarkEntryVerified(book, e, { note: '人工校对队列：标记已核对（不入库）' });
          toast('已标记为人工核对，仍未进入正式词库', 'ok'); refresh(); return;
        }
        if (act === 'accept') { await tbReviewActionApply(book, e, 'accept', { note: '人工接受当前修正' }); toast('已接受修正（confirmed 仍为 false）', 'ok'); refresh(); return; }
        if (act === 'edit') { tbOpenQueueEdit(book, e); return; }
        if (act === 'reocr') { await tbReviewActionApply(book, e, 'reocr'); toast('已标记待重新识别（本阶段不新增 OCR 调用）', 'ok'); refresh(); return; }
        if (act === 'invalid') { await tbReviewActionApply(book, e, 'invalid'); toast('已标记无效（原文保留，未删除）', 'ok'); refresh(); return; }
        if (act === 'skip') { await tbReviewActionApply(book, e, 'skip'); toast('已暂时跳过', 'ok'); refresh(); return; }
        if (act === 'undo') {
          const logs = (await tbReviewActions(book.id)).filter(l => l.entryId === e.id && !l.undone);
          if (!logs.length) { toast('该词条没有可撤销的操作', 'warn'); return; }
          await tbReviewActionUndo(logs[logs.length - 1].actionId); toast('已撤销上一步操作', 'ok'); refresh(); return;
        }
        if (act === 'awake-entry' || act === 'awake-notentry') {
          await tbSetHeadwordVerdict(e, act === 'awake-entry' ? 'entry' : 'not-entry', '人工在队列页对照 p23 原图判定');
          toast(act === 'awake-entry' ? '已确认为独立词条（仍需单独确认才入库）' : '已标记为非词条（未删除）', 'ok'); refresh(); return;
        }
        if (act === 'link') {
          tbPickHostEntry(cache, e.pageNo, async (targetId) => {
            const target = (cache.entries || []).find(x => x.id === targetId);
            if (!target) return;
            await tbReviewActionApply(book, target, 'link', {
              text: String(e.example || e.meaning || '').slice(0, 400),
              fromPage: e.pageNo, source: 'manual-queue-link',
              note: '从队列关联：' + e.word
            });
            toast('已关联到「' + target.word + '」', 'ok'); refresh();
          }, e);
          return;
        }
      }

      if (it.kind === 'edge') {
        const p = pageOf(it.pageNo);
        const cs = (p && p.edgeReview && p.edgeReview.parsed && p.edgeReview.parsed.continuations) || [];
        const c = cs[it.index];
        if (act === 'edge-skip') {
          if (c) { c.userKeptFragment = true; c.skippedAt = Date.now(); await TB.savePage(p); }
          toast('已暂时跳过该跨页结论（原文保留）', 'ok'); refresh(); return;
        }
        if (act === 'edge-confirm') {
          tbPickHostEntry(cache, it.prevPageNo, async (targetId) => {
            const target = (cache.entries || []).find(x => x.id === targetId);
            if (!target || !c) return;
            await tbAttachContinuationToEntry(target, c.text, {
              fromPage: c.sourcePage || it.pageNo, column: c.column,
              evidence: c.evidence, source: 'manual-edge-confirm'
            });
            c.userConfirmed = true; c.userConfirmedAt = Date.now();
            if (p.edgeReview) p.edgeReview.pending = Math.max(0, (p.edgeReview.pending || 0) - 1);
            await TB.savePage(p);
            toast('确认后已合并到「' + target.word + '」', 'ok'); refresh();
          });
          return;
        }
      }

      if (it.kind === 'fragment') {
        const p = pageOf(it.pageNo);
        const idx = it.fragIndex;
        if (!p) return;
        const f = (p.continuationFragments || [])[idx];
        if (act === 'frag-link') {
          tbPickHostEntry(cache, it.pageNo, async (targetId) => {
            const target = (cache.entries || []).find(x => x.id === targetId);
            if (!target) return;
            await tbAttachContinuationToEntry(target, tbFragText(f), { fromPage: it.pageNo, column: f.column, source: 'manual-fragment' });
            await tbReviewFragment(p, idx, 'attached', { hostEntryId: target.id });
            toast('片段已关联到「' + target.word + '」', 'ok'); refresh();
          }, f);
          return;
        }
        if (act === 'frag-independent') { await tbCreateEntryFromFragment(book, p, f); await tbReviewFragment(p, idx, 'independent'); toast('已创建独立条目（待命名、未确认）', 'ok'); refresh(); return; }
        if (act === 'frag-invalid') { await tbReviewFragment(p, idx, 'invalid', { note: '队列人工标记无效' }); toast('已标记无效（原文保留）', 'ok'); refresh(); return; }
        if (act === 'frag-skip') { await tbReviewFragment(p, idx, 'kept', { note: '暂时跳过' }); toast('已暂时跳过', 'ok'); refresh(); return; }
      }
    } catch (err) { toast('操作失败：' + err.message, 'bad'); }
    finally { window.__TB_QUEUE_BUSY = false; btn.disabled = false; }
  }));
}
