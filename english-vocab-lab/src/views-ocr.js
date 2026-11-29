/* ============================================================
   手写作业批改：上传 → 识别 → 确认 → 批改 → 归档
   ============================================================ */
let OCRV = {
  stage: 'setup', assignmentId: '', customKey: '', pages: [], active: 0,
  provider: (typeof SETTINGS !== 'undefined' && SETTINGS.ocrProvider) || 'gemini', items: [], raw: '', error: '', busy: false, progress: '',
  report: null, homeworkId: null, manualText: '', bridgeText: '', testMsg: '', zoom: 1,
  sfCors: null, sfModels: null, sfModelMeta: null, sfMsg: '', compare: null, lastUnified: null, preprocessNotes: []
};

function resetOcr(keepPages = false) {
  OCRV = {
    stage: 'setup', assignmentId: '', customKey: '', pages: keepPages ? OCRV.pages : [], active: 0,
    provider: OCRV.provider || 'gemini', items: [], raw: '', error: '', busy: false, progress: '',
    report: null, homeworkId: null, manualText: '', bridgeText: '', testMsg: '', zoom: OCRV.zoom || 1,
    sfCors: null, sfModels: null, sfModelMeta: null, sfMsg: '', compare: null, lastUnified: null, preprocessNotes: []
  };
}

function resetOcrFlow(assignmentId = '') {
  const keepPages = OCRV.pages || [];
  OCRV = {
    stage: 'setup', assignmentId, customKey: '', pages: keepPages, active: 0,
    provider: OCRV.provider || SETTINGS.ocrProvider || 'gemini', items: [], raw: '', error: '', busy: false, progress: '',
    report: null, homeworkId: null, manualText: '', bridgeText: '', testMsg: '', zoom: OCRV.zoom || 1,
    sfCors: null, sfModels: null, sfModelMeta: null, sfMsg: '', compare: null, lastUnified: null, preprocessNotes: []
  };
}

function consumePendingAssignment() {
  let pending = '';
  try { pending = sessionStorage.getItem('evlab.ocr.assignment') || ''; } catch (e) { return; }
  if (!pending) return;
  try { sessionStorage.removeItem('evlab.ocr.assignment'); } catch (e) { }
  const a = STATE.assignments.find(x => x.id === pending);
  if (!a) { toast('找不到对应的试卷任务，可能已被删除', 'warn', 3500); return; }
  resetOcrFlow(a.id);
  toast(`已绑定试卷 ${a.taskId} · ${a.title}（${a.items.length} 题）`, 'ok', 3500);
}

function ocrQuestionPrompt(a, qno) {
  const it = a?.items?.find(x => x.no === qno);
  if (!it) return '';
  if (it.listen) return '听力题（由网页播放）';
  return it.prompt || '';
}

function currentAssignment() {  if (OCRV.assignmentId) return STATE.assignments.find(a => a.id === OCRV.assignmentId);
  if (OCRV.customKey.trim()) {
    const items = parseNumberedText(OCRV.customKey, { confidence: 1 }).map((it, i) => ({
      no: it.qno || i + 1, prompt: '（自定义答案表）', answer: it.text, type: /[\u4e00-\u9fa5]/.test(it.text) ? 'zh' : 'word', kind: 'word', refId: ''
    }));
    return { id: 'custom', taskId: 'CUSTOM', title: '自定义答案表', items, createdAt: Date.now() };
  }
  return null;
}

VIEWS.ocr = {
  title: '手写批改',
  render() {
    consumePendingAssignment();
    if (OCRV.stage === 'confirm') return renderOcrConfirm();
    if (OCRV.stage === 'report') return renderOcrReport();
    return renderOcrSetup();
  },
  mount() {
    if (OCRV.stage === 'confirm') return mountOcrConfirm();
    if (OCRV.stage === 'report') return mountOcrReport();
    mountOcrSetup();
  }
};

function renderOcrSetup() {
  const a = currentAssignment();
  const assignments = STATE.assignments.slice().sort((x, y) => y.createdAt - x.createdAt);
  const providerNames = { gemini: 'Gemini 视觉', siliconflow: '硅基流动视觉', paddle: 'PaddleOCR 本地', space: 'OCR.space', bridge: '外部桥接', manual: '纯手动录入' };
  return `
  ${pageHead('手写作业批改', '按“上传 → 识别 → 人工确认 → 批改 → 归档”执行。识别结果不会直接判分，也不会为了让答案正确而修改你的手写内容。', `
    <button class="btn" data-nav="#/paper">${icon('printer')} 生成试卷</button>
    <button class="btn ghost" id="ocr-reset">${icon('refresh')} 清空当前任务</button>`)}
  ${OCRV.error ? `<div class="card pad" style="margin-bottom:14px;border-color:var(--red);background:var(--red-soft)">
    <div class="row" style="align-items:flex-start"><span style="color:var(--red);margin-top:2px">${icon('alert')}</span><div style="flex:1"><b>识别没有完成</b><div class="small" style="margin-top:3px">${esc(OCRV.error)}</div><div class="tiny muted" style="margin-top:4px">可以改用其他识别模式，或在下方手动录入答案后直接批改。</div></div></div>
  </div>` : ''}
  <div class="grid" style="grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);align-items:start">
    <div class="stack">
      <div class="card">
        <div class="card-h"><span class="badge info">1</span><h3>选择听写任务</h3><a href="#/paper" class="small">生成新任务 →</a></div>
        <div class="card-b">
          ${assignments.length ? `<div class="field"><label>已有任务</label>
            <select class="select" id="ocr-assignment">
              <option value="">— 选择一套已生成的试卷 —</option>
              ${assignments.slice(0, 20).map(x => `<option value="${x.id}" ${OCRV.assignmentId === x.id ? 'selected' : ''}>${esc(x.taskId)} · ${esc(x.title)}（${x.items.length} 题）</option>`).join('')}
            </select></div>
            ${a ? `<div class="row wrap" style="margin-top:10px"><span class="badge ok">${a.items.length} 题</span><span class="small muted">${esc(a.taskId)} · ${fmtDate(a.createdAt)}</span></div>` : `<div class="hint" style="margin-top:8px">选择任务后，系统会按题号自动匹配标准答案。</div>`}`
            : `<div class="empty" style="padding:18px">${icon('file')}<div class="empty-title">还没有试卷任务</div><div class="tiny">可以先识别，再手工填写答案表；但自动批改需要标准答案。</div><div style="margin-top:10px"><button class="btn sm" data-nav="#/paper">生成第一套试卷</button></div></div>`}
          <details style="margin-top:12px">
            <summary class="small" style="cursor:pointer;color:var(--accent-text)">没有试卷？粘贴一份快速答案表</summary>
            <textarea class="textarea" id="ocr-customkey" style="margin-top:8px" placeholder="每行一题，例如：&#10;1. commit&#10;2. essential&#10;3. significant">${esc(OCRV.customKey)}</textarea>
            <div class="hint">格式：题号. 标准答案。中文释义题会自动按释义判分。</div>
          </details>
        </div>
      </div>

      <div class="card">
        <div class="card-h"><span class="badge info">2</span><h3>上传作业照片</h3><span class="small muted">${OCRV.pages.length} 页</span></div>
        <div class="card-b">
          <div class="dropzone" id="ocr-drop">
            ${icon('camera')}
            <div style="font-weight:600">拖入图片或点击选择</div>
            <div class="small muted" style="margin-top:3px">JPG / PNG / WEBP / PDF · 可多选 · 单张建议不超过 10MB</div>
            <div class="row" style="justify-content:center;margin-top:12px;gap:8px">
              <button class="btn sm" id="ocr-pick">${icon('upload')} 选择文件</button>
              <button class="btn sm" id="ocr-camera-btn">${icon('camera')} 拍照</button>
            </div>
          </div>
          <input type="file" id="ocr-file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden>
          <input type="file" id="ocr-camera" accept="image/*" capture="environment" hidden>
          ${OCRV.pages.length ? `<div class="thumbs" style="margin-top:12px">
            ${OCRV.pages.map((p, i) => `<div class="thumb" style="${OCRV.active === i ? 'outline:2px solid var(--accent)' : ''}">
              <img src="${safeImg(p.dataUrl)}" alt="第 ${i + 1} 页" data-ocr-page="${i}">
              <button class="x" data-ocr-delpage="${i}" title="移除">×</button>
              <span style="position:absolute;left:4px;bottom:4px;background:rgba(0,0,0,.62);color:#fff;font-size:10px;padding:1px 5px;border-radius:4px">第 ${i + 1} 页</span>
            </div>`).join('')}
          </div>` : ''}
          ${OCRV.pages.length ? `<div class="row wrap" style="margin-top:10px">
            <span class="small muted">图片预处理：</span>
            <button class="btn sm" data-imgtool="rotL">${icon('refresh')} 左转</button>
            <button class="btn sm" data-imgtool="rotR">${icon('refresh')} 右转</button>
            <button class="btn sm" data-imgtool="crop">${icon('crop') || icon('grid')} 裁切 / 透视</button>
            <button class="btn sm" data-imgtool="edge">${icon('wand')} 自动找纸边</button>
            <button class="btn sm" data-imgtool="adjust">${icon('sun')} 亮度/对比度</button>
            <span class="spacer"></span>
            <button class="btn sm ghost" data-imgtool="zoomOut" title="缩小">−</button>
            <span class="tiny muted">${Math.round((OCRV.zoom || 1) * 100)}%</span>
            <button class="btn sm ghost" data-imgtool="zoomIn" title="放大">＋</button>
            <button class="btn sm ghost" data-imgtool="zoomReset">适应</button>
          </div>` : ''}
        </div>
      </div>

      <div class="card">
        <div class="card-h"><span class="badge info">3</span><h3>识别方式</h3><span class="small muted">当前：${providerNames[OCRV.provider]}</span></div>
        <div class="card-b">
          <div class="mode-grid">
            ${[
              ['gemini', 'AI 视觉识别', 'Gemini · 适合手写'],
              ['siliconflow', '硅基流动视觉', '国内端点 · OpenAI 兼容 · 需 Key 或本地代理'],
              ['paddle', '本地 PaddleOCR', '不上传第三方 · 需本地服务'],
              ['space', 'OCR.space', '免费 API · 印刷文字更稳'],
              ['bridge', '外部网页桥接', '无 Key 时复制粘贴'],
              ['manual', '纯手动录入', '不依赖任何 OCR']
            ].map(([k, n, d]) => `<button class="mode-card ${OCRV.provider === k ? 'active' : ''}" data-ocr-provider="${k}"><b>${n}</b><span>${d}</span></button>`).join('')}
          </div>
          <div class="hr"></div>
          ${renderProviderConfig()}
        </div>
      </div>
      ${renderAdvancedOcr()}
    </div>

    <div class="stack">
      <div class="card">
        <div class="card-h"><h3>当前页预览</h3>${OCRV.pages.length ? `<span class="small muted">第 ${OCRV.active + 1} / ${OCRV.pages.length} 页</span>` : ''}</div>
        <div class="card-b">
          ${OCRV.pages.length ? `<div class="img-viewer" style="overflow:auto;max-height:62vh;display:block"><img id="ocr-preview-img" src="${safeImg(OCRV.pages[OCRV.active].dataUrl)}" alt="作业预览" style="width:${Math.round((OCRV.zoom || 1) * 100)}%;max-width:none;max-height:none">` + `</div>
            <div class="small muted" style="margin-top:8px">旋转与裁切只影响发送给识别服务的图片，不改动原图，除非你重新上传。</div>`
            : `<div class="empty" style="padding:34px 12px">${icon('camera')}<div class="empty-title">还没有图片</div><div class="tiny">拍照时尽量让纸面占满画面、光线均匀、字迹清晰。</div></div>`}
        </div>
      </div>
      <div class="card">
        <div class="card-h"><h3>开始识别</h3></div>
        <div class="card-b">
          <div class="row wrap" style="gap:8px;margin-bottom:10px">
            <span class="badge ${SETTINGS.allowCloudUpload ? 'warn' : 'ok'}">${SETTINGS.allowCloudUpload ? '允许发送到云端' : '仅本地处理'}</span>
            <label class="check" style="margin-left:auto"><input type="checkbox" id="ocr-allow-cloud" ${SETTINGS.allowCloudUpload ? 'checked' : ''}><span class="small">允许上传云端</span></label>
          </div>
          <button class="btn primary lg" id="ocr-run" style="width:100%" ${OCRV.busy ? 'disabled' : ''}>
            ${OCRV.busy ? '<span class="spinner"></span> 识别中…' : `${icon('sparkles')} 开始识别`}
          </button>
          <div class="hint" id="ocr-progress" style="margin-top:8px">${esc(OCRV.progress || '识别后先进入确认页，不会直接判分。')}</div>
          <div class="hr"></div>
          <div class="row wrap" style="justify-content:space-between"><span class="tiny muted">今日调用：Gemini ${OcrCalls.get('gemini')} 次 · OCR.space ${OcrCalls.get('ocrspace')} 次</span><a class="tiny" href="#/settings">OCR 设置 →</a></div>
        </div>
      </div>
      ${renderCompareCard()}
      <div class="card">
        <div class="card-h"><h3>容易混淆的手写字符</h3></div>
        <div class="card-b">
          <div class="pill-list"><span class="pill">a / o</span><span class="pill">i / l</span><span class="pill">u / v</span><span class="pill">m / n</span><span class="pill">rn / m</span><span class="pill">cl / d</span></div>
          <div class="hint" style="margin-top:8px">低置信度字符不会被自动猜测。请逐题核对，确认后再批改。</div>
        </div>
      </div>
    </div>
  </div>`;
}

function renderAdvancedOcr() {
  const engines = ['gemini', 'siliconflow', 'paddle', 'space', 'bridge', 'manual'];
  const names = { gemini: 'Gemini', siliconflow: '硅基流动', paddle: 'PaddleOCR', space: 'OCR.space', bridge: '外部桥接', manual: '手动录入' };
  const budget = OcrBudget.status();
  const pack = tbPromptPack();
  const pp = SETTINGS.ocrPreprocess || {};
  const chain = (SETTINGS.ocrFallbackChain || []).join(',');
  return `<div class="card" style="margin-top:14px">
    <div class="card-h"><h3>多引擎与高级选项</h3><span class="small muted">每项都真实生效；未配置的引擎不会发请求</span></div>
    <div class="card-b">
      <div class="stack" style="gap:5px">
        ${engines.map(k => { const s = tbEngineStatus(k); return `<div class="row wrap" style="gap:6px;border-top:1px solid var(--line);padding:4px 0">
          <b class="small" style="min-width:96px">${names[k]}</b>
          <span class="badge ${s.status === 'verified' || s.status === 'available' ? 'ok' : s.status === 'unconfigured' || s.status === 'unavailable' ? 'bad' : 'muted'}">${esc(s.label)}</span>
          <span class="tiny muted">${esc(s.reason)}</span>
        </div>`; }).join('')}
      </div>
      <div class="hr"></div>
      <div class="row wrap" style="gap:10px">
        <label class="check"><input type="checkbox" id="adv-local-only" ${SETTINGS.localOnly ? 'checked' : ''}><span class="small">纯本地模式（拒绝云端）</span></label>
        <label class="check"><input type="checkbox" id="adv-cloud" ${SETTINGS.allowCloudUpload ? 'checked' : ''}><span class="small">允许上传云端</span></label>
        <label class="check"><input type="checkbox" id="adv-cache" ${SETTINGS.ocrCacheEnabled ? 'checked' : ''}><span class="small">启用缓存</span></label>
      </div>
      <div class="form-grid" style="margin-top:8px">
        <div class="field"><label>降级顺序（逗号分隔，留空=不降级）</label><input class="input" id="adv-chain" value="${esc(chain)}" placeholder="paddle,siliconflow,gemini"><div class="hint">只在上一引擎失败时按此顺序尝试。</div></div>
        <div class="field"><label>允许降级到云端</label><label class="check"><input type="checkbox" id="adv-cloud-fallback" ${SETTINGS.ocrAllowCloudFallback ? 'checked' : ''}><span class="small">默认关闭，避免自动产生费用</span></label></div>
        <div class="field"><label>今日预算上限（tokens，0=不限）</label><input class="input" type="number" id="adv-budget" value="${+SETTINGS.siliconflowBudgetTokens}" style="max-width:160px"></div>
        <div class="field"><label>单价（元/百万 tokens）：输入 / 输出</label><div class="row"><input class="input" type="number" id="adv-price-in" value="${+SETTINGS.siliconflowPriceIn}" style="max-width:100px"><input class="input" type="number" id="adv-price-out" value="${+SETTINGS.siliconflowPriceOut}" style="max-width:100px"></div><div class="hint">不知道单价就留 0：界面显示「无法估算」，不编数字。</div></div>
        <div class="field"><label>低置信度阈值（低于则标黄待确认）</label><input class="input" type="number" step="0.05" min="0" max="1" id="adv-threshold" value="${+SETTINGS.ocrConfidenceThreshold}" style="max-width:120px"></div>
      </div>
      <div class="hr"></div>
      <div class="small" style="margin-bottom:6px">预处理（只改发送副本，原图不动）</div>
      <div class="row wrap" style="gap:10px">
        <label class="check"><span class="small">旋转</span><select class="select" id="adv-pp-rotate" style="width:auto"><option value="0" ${pp.rotate === 0 ? 'selected' : ''}>0°</option><option value="90" ${pp.rotate === 90 ? 'selected' : ''}>90°</option><option value="180" ${pp.rotate === 180 ? 'selected' : ''}>180°</option><option value="270" ${pp.rotate === 270 ? 'selected' : ''}>270°</option></select></label>
        <label class="check"><input type="checkbox" id="adv-pp-deshadow" ${pp.deshadow ? 'checked' : ''}><span class="small">去阴影</span></label>
        <label class="check"><input type="checkbox" id="adv-pp-binarize" ${pp.binarize ? 'checked' : ''}><span class="small">二值化</span></label>
        <label class="check"><input type="checkbox" id="adv-pp-perspective" ${pp.perspective ? 'checked' : ''}><span class="small">透视矫正</span></label>
        <label class="check"><input type="checkbox" id="adv-pp-columns" ${pp.columns ? 'checked' : ''}><span class="small">按栏裁切</span></label>
      </div>
      ${OCRV.preprocessNotes && OCRV.preprocessNotes.length ? `<div class="hint">上次预处理：${esc(OCRV.preprocessNotes.join('；'))}</div>` : ''}
      <div class="hr"></div>
      <div class="small" style="margin-bottom:6px">提示词模板（当前 <code>${esc(pack.key)}</code> · 版本 <code>${esc(pack.version)}</code>）</div>
      <div class="row wrap" style="gap:8px">
        <select class="select" id="adv-prompt-key" style="max-width:180px">
          ${['vocab', 'handwriting', 'exam'].map(k => `<option value="${k}" ${pack.key === k ? 'selected' : ''}>${{ vocab: '词汇书正文', handwriting: '手写作业', exam: '试卷' }[k]}</option>`).join('')}
        </select>
        <button class="btn sm" id="adv-prompt-save">保存为新版本</button>
        <button class="btn sm ghost" id="adv-prompt-rollback" ${(SETTINGS.promptHistory || []).length ? '' : 'disabled'}>回滚上一版</button>
      </div>
      <textarea class="textarea" id="adv-prompt-text" style="margin-top:8px;min-height:120px;font-family:var(--mono);font-size:11.5px">${esc(pack.text)}</textarea>
      <div class="hint">模板变更会写入历史并体现在识别结果的 <code>promptVersion</code> 里；当前共 ${(SETTINGS.promptHistory || []).length} 个历史版本。</div>
      <div class="hr"></div>
      <div class="row wrap" style="gap:10px">
        <span class="tiny muted">今日用量：${esc(OcrUsage.costLabel('siliconflow'))}</span>
        <span class="tiny muted">预算：${budget.limit ? (budget.used + ' / ' + budget.limit + ' tokens') : '未设置上限'}</span>
        <span class="tiny muted">缓存：${OcrCache.count()} 条</span>
        <span class="spacer"></span>
        <button class="btn sm ghost" id="adv-cache-clear">清空缓存</button>
      </div>
    </div>
  </div>`;
}

function renderCompareCard() {
  const c = OCRV.compare;
  const opts = [['gemini', 'Gemini'], ['siliconflow', '硅基流动'], ['paddle', 'PaddleOCR'], ['space', 'OCR.space']];
  const sel = (id, v) => `<select class="select" id="${id}" style="width:auto">${opts.map(([k, n]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  return `<div class="card">
    <div class="card-h"><h3>双引擎对比</h3><span class="badge muted">同一页 · 并排差异</span></div>
    <div class="card-b">
      <div class="row wrap" style="gap:8px">
        ${sel('cmp-a', (c && c.a && c.a.provider) || 'gemini')}
        <span class="small muted">vs</span>
        ${sel('cmp-b', (c && c.b && c.b.provider) || 'siliconflow')}
        <button class="btn sm" id="cmp-run" ${OCRV.pages.length ? '' : 'disabled'}>运行对比</button>
      </div>
      ${!OCRV.pages.length ? '<div class="hint" style="margin-top:6px">先上传图片；没有图片时不会发起请求。</div>' : ''}
      ${c ? `<div class="grid g2" style="gap:10px;margin-top:10px">
        ${['a', 'b'].map(k => { const x = c[k]; return `<div class="card" style="background:var(--surface-2);padding:8px">
          <div class="row"><b class="small">${esc(x.provider)}</b><span class="spacer"></span>
          ${x.error ? '<span class="badge bad">失败</span>' : '<span class="badge ok">' + x.items.length + ' 条</span>'}</div>
          ${x.error ? `<div class="hint" style="color:var(--red)">${esc(x.error)}</div>` : `<div class="small" style="max-height:140px;overflow:auto;white-space:pre-wrap">${esc(x.items.slice(0, 8).map(i => i.text).join('\n'))}</div>`}
          <button class="btn sm ghost" data-cmp-adopt="${k}" ${x.error || !x.items.length ? 'disabled' : ''}>采用 ${k.toUpperCase()}</button>
        </div>`; }).join('')}
      </div>
      <div class="table-wrap" style="margin-top:8px;max-height:180px;overflow:auto"><table class="table"><thead><tr><th>#</th><th>A</th><th>B</th><th>差异</th></tr></thead><tbody>
        ${(c.diff || []).slice(0, 40).map(r => `<tr><td>${r.i}</td><td class="small">${esc(r.a)}</td><td class="small">${esc(r.b)}</td><td>${r.same ? '<span class="badge muted">同</span>' : '<span class="badge warn">异</span>'}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="hint" style="margin-top:6px">对比会分别调用两个引擎；未配置/被拒的引擎会显示真实失败原因，不会伪造结果。</div>'}
    </div>
  </div>`;
}

function renderProviderConfig() {
  const p = OCRV.provider;
  if (p === 'gemini') {
    return `<div class="stack" style="gap:10px">
      <div class="field"><label>Gemini API Key（仅保存在本次浏览器会话）</label>
        <div class="input-group"><input class="input" type="password" id="key-gemini" placeholder="${KeyStore.get('gemini') ? '已保存，如需更换请直接覆盖' : '粘贴 API Key，不会写入 LocalStorage'}" autocomplete="off">
        <button class="btn sm" id="test-gemini">测试连接</button></div>
      </div>
      <div class="form-grid">
        <div class="field"><label>模型名称（可修改）</label><input class="input" id="gemini-model" value="${esc(SETTINGS.geminiModel)}"><div class="hint">若返回 404，请换成你账号可用的支持图片输入的模型。</div></div>
        <div class="field"><label>API 地址</label><input class="input" id="gemini-endpoint" value="${esc(SETTINGS.geminiEndpoint)}"></div>
      </div>
      <div class="row wrap"><button class="btn sm ghost" id="clear-gemini">清除本次会话密钥</button><span class="tiny muted">图片会发送给 Google Gemini，注意不要上传含隐私的作业。</span></div>
      <div id="ocr-test-msg" class="small">${esc(OCRV.testMsg || '')}</div>
      <details><summary class="small" style="cursor:pointer">查看/编辑发送给模型的识别提示词</summary>
        <textarea class="textarea" id="ocr-prompt" style="margin-top:8px;min-height:150px;font-family:var(--mono);font-size:11.5px">${esc(SETTINGS.handwritingPrompt)}</textarea>
        <button class="btn sm" id="save-prompt" style="margin-top:8px">保存提示词</button>
      </details>
    </div>`;
  }
  if (p === 'siliconflow') {
    const mode = sfProxy() ? 'proxy' : 'direct';
    const st = tbEngineStatus('siliconflow');
    const cors = OCRV.sfCors;
    return `<div class="stack" style="gap:10px">
      <div class="row wrap" style="gap:6px">
        <span class="badge ${mode === 'proxy' ? 'ok' : 'warn'}">当前模式：${mode === 'proxy' ? '经本地代理' : '直连'}</span>
        <span class="badge ${st.status === 'verified' ? 'ok' : st.status === 'unconfigured' ? 'bad' : 'muted'}">${esc(st.label)}</span>
        <span class="tiny muted">${esc(st.reason)}</span>
      </div>
      <div class="field"><label>硅基流动 API Key（仅本次会话；代理模式可留空）</label>
        <div class="input-group"><input class="input" type="password" id="key-siliconflow" placeholder="${KeyStore.get('siliconflow') ? '已保存，如需更换请直接覆盖' : '粘贴 Key，不写入 LocalStorage'}" autocomplete="off">
        <button class="btn sm" id="clear-sf">清除</button></div>
      </div>
      <div class="form-grid">
        <div class="field"><label>API 地址（可改）</label><input class="input" id="sf-endpoint" value="${esc(SETTINGS.siliconflowEndpoint)}"></div>
        <div class="field"><label>视觉模型（先从真实列表选择，或手填）</label><input class="input" id="sf-model" value="${esc(SETTINGS.siliconflowModel)}" placeholder="先拉取模型列表，或手动填写模型名">
          ${OCRV.sfModelMeta && OCRV.sfModelMeta.chatVision && OCRV.sfModelMeta.chatVision.length ? `<div class="row wrap" style="gap:6px;margin-top:6px">
            <select class="select" id="sf-model-select" style="max-width:260px">
              ${OCRV.sfModelMeta.chatVision.map(m => `<option value="${esc(m.id)}" ${SETTINGS.siliconflowModel === m.id ? 'selected' : ''}>${esc(m.id)}${m.status === 'available' ? ' ✓已验证' : m.status === 'error' ? ' ✗失败' : ''}</option>`).join('')}
            </select>
            <button class="btn sm" id="sf-model-apply">应用所选</button>
            <span class="tiny muted">可聊天视觉候选 ${OCRV.sfModelMeta.chatVision.length} 个；已排除纯文本 ${OCRV.sfModelMeta.textOnly.length} 个、非聊天视觉 ${(OCRV.sfModelMeta.nonChatVision || []).length} 个</span>
          </div>` : ''}</div>
        <div class="field"><label>本地代理地址（留空=直连）</label><input class="input" id="sf-proxy" value="${esc(SETTINGS.siliconflowProxyUrl)}" placeholder="http://127.0.0.1:8790"></div>
        <div class="field"><label>超时 ms / 重试次数</label><div class="row"><input class="input" type="number" id="sf-timeout" value="${+SETTINGS.siliconflowTimeoutMs}" style="max-width:110px"><input class="input" type="number" id="sf-retries" value="${+SETTINGS.siliconflowRetries}" style="max-width:80px"></div></div>
      </div>
      <div class="row wrap" style="gap:6px">
        <button class="btn sm" id="test-sf-cors">CORS 实测（最小请求）</button>
        <button class="btn sm ghost" id="test-sf-models">拉取真实模型列表</button>
        <button class="btn sm ghost" id="test-sf-model">测试当前模型</button>
        <button class="btn sm ghost" id="save-sf">保存配置</button>
      </div>
      <div id="sf-cors-msg" class="small" style="white-space:pre-wrap">${esc(cors ? ('结论：' + cors.conclusion + '\nGET：' + JSON.stringify(cors.get) + '\nPOST：' + JSON.stringify(cors.post) + '\n耗时：' + cors.elapsedMs + ' ms') : (OCRV.sfMsg || ''))}</div>
      ${OCRV.sfModels ? `<div class="hint">模型列表（${OCRV.sfModels.length}）：${esc(OCRV.sfModels.slice(0, 20).join('、'))}</div>` : ''}
      <div class="hint">直连会从 <code>file://</code> 向 <code>${esc(sfBase())}</code> 发请求；若被 CORS 拦截，请用仓库里的单文件本地代理，或改填同协议端点。代理模式不会把 Key 发到浏览器侧。</div>
    </div>`;
  }
  if (p === 'paddle') {
    return `<div class="stack" style="gap:10px">
      <div class="field"><label>本地服务地址</label><div class="input-group"><input class="input" id="paddle-url" value="${esc(SETTINGS.paddleUrl)}"><button class="btn sm" id="test-paddle">测试连接</button></div></div>
      <div id="ocr-test-msg" class="small">${esc(OCRV.testMsg || '')}</div>
      <div class="explain" style="font-size:12px">
        <b>需要额外安装，不是网页自带能力。</b> 本页会向该地址 POST <code>multipart/form-data</code>（字段名 <code>file</code>），期望返回 <code>{ "items": [{ "questionNumber": 1, "recognizedText": "...", "confidence": 0.9 }] }</code>，也兼容 PaddleOCR 原始 <code>result</code> 结构。
        <div style="margin-top:6px">示例启动方式（需自行准备 Python 环境）：<div class="mono tiny" style="margin-top:4px;background:var(--surface-3);padding:7px;border-radius:6px;white-space:pre-wrap">pip install paddleocr paddlepaddle fastapi uvicorn python-multipart
# 自行编写一个包装服务：接收 file，调用 PaddleOCR，返回 JSON，并允许 CORS</div></div>
        未启动服务时，测试会明确失败，不会假装已连接。图片不离开本机。
      </div>
      <div class="row wrap"><a class="btn sm ghost" href="https://www.paddleocr.ai/" target="_blank" rel="noopener">${icon('external')} PaddleOCR 文档</a></div>
    </div>`;
  }
  if (p === 'space') {
    return `<div class="stack" style="gap:10px">
      <div class="field"><label>OCR.space API Key</label><input class="input" type="password" id="key-space" placeholder="${KeyStore.get('ocrspace') ? '已保存（本次会话）' : '免费 Key 可在 ocr.space 申请'}" autocomplete="off"></div>
      <div class="row wrap"><button class="btn sm" id="test-space">测试连接</button><button class="btn sm" id="clear-space">清除密钥</button><a class="btn sm ghost" href="https://ocr.space/ocrapi" target="_blank" rel="noopener">${icon('external')} 申请免费 Key</a></div>
      <div id="ocr-test-msg" class="small">${esc(OCRV.testMsg || '')}</div>
      <div class="hint">OCR.space 对印刷体更可靠，手写体精度有限。本应用不会把它标为高精度手写识别，所有结果都需要确认。免费额度与速率以官网为准。</div>
    </div>`;
  }
  if (p === 'bridge') {
    return `<div class="stack" style="gap:10px">
      <div class="explain" style="font-size:12px">浏览器无法读取其他网站的页面内容。这里的桥接是<b>手动复制粘贴</b>：在外部网页上传图片、粘贴提示词、复制返回结果，再回到这里粘贴。</div>
      <div class="row wrap" style="gap:8px">
        <button class="btn sm primary" id="bridge-open">${icon('external')} 打开 Google AI Studio</button>
        <button class="btn sm" id="bridge-copy">${icon('copy')} 复制识别提示词</button>
      </div>
      <div class="field"><label>粘贴外部识别结果（JSON 或“题号. 答案”逐行文本）</label>
        <textarea class="textarea" id="bridge-text" style="min-height:120px" placeholder='{"pages":[{"items":[{"questionNumber":1,"recognizedText":"example","confidence":0.9}]}]} 或 1. example'>${esc(OCRV.bridgeText)}</textarea></div>
      <button class="btn" id="bridge-parse">${icon('arrowRight')} 解析并进入确认页</button>
    </div>`;
  }
  return `<div class="stack" style="gap:10px">
    <div class="field"><label>逐行输入识别结果（每行一题，可带题号）</label>
      <textarea class="textarea" id="manual-text" style="min-height:150px" placeholder="1. example&#10;2. significant&#10;3. essential">${esc(OCRV.manualText)}</textarea></div>
    <button class="btn primary" id="manual-parse">${icon('arrowRight')} 用这些答案进入确认页</button>
    <div class="hint">纯手动模式不需要上传图片，也不会调用任何外部服务。若已选任务，将按题号匹配答案。</div>
  </div>`;
}

function mountOcrSetup() {
  if (OCRV.busy) { $('#ocr-run')?.setAttribute('disabled', ''); }
  $('#ocr-reset')?.addEventListener('click', async () => {
    if (await confirmDialog('清空当前上传与识别结果？已归档的作业不会受影响。', { okText: '清空', danger: true })) { resetOcr(false); renderRoute(); }
  });
  const sel = $('#ocr-assignment');
  if (sel) sel.addEventListener('change', () => { OCRV.assignmentId = sel.value; OCRV.customKey = ''; renderRoute(); });
  const ck = $('#ocr-customkey');
  if (ck) ck.addEventListener('input', () => { OCRV.customKey = ck.value; OCRV.assignmentId = ''; });

  const file = $('#ocr-file'), cam = $('#ocr-camera');
  $('#ocr-pick')?.addEventListener('click', (e) => { e.stopPropagation(); file.click(); });
  $('#ocr-camera-btn')?.addEventListener('click', (e) => { e.stopPropagation(); cam.click(); });
  $('#ocr-drop')?.addEventListener('click', (e) => { if (!e.target.closest('button')) file.click(); });
  file?.addEventListener('change', () => handleOcrFiles(file.files));
  cam?.addEventListener('change', () => handleOcrFiles(cam.files));
  const drop = $('#ocr-drop');
  if (drop) {
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => { if (e.dataTransfer.files?.length) handleOcrFiles(e.dataTransfer.files); });
  }
  $$('[data-ocr-page]').forEach(img => img.addEventListener('click', () => { OCRV.active = +img.dataset.ocrPage; renderRoute(); }));
  $$('[data-ocr-delpage]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    OCRV.pages.splice(+b.dataset.ocrDelpage, 1);
    OCRV.active = clamp(OCRV.active, 0, Math.max(0, OCRV.pages.length - 1));
    renderRoute();
  }));
  $$('[data-imgtool]').forEach(b => b.addEventListener('click', () => handleImgTool(b.dataset.imgtool)));
  $$('[data-ocr-provider]').forEach(b => b.addEventListener('click', () => { OCRV.provider = b.dataset.ocrProvider; OCRV.testMsg = ''; renderRoute(); }));

  $('#ocr-allow-cloud')?.addEventListener('change', e => { saveSettings({ allowCloudUpload: e.target.checked }); toast(e.target.checked ? '已允许云端识别，发送前仍会再次确认' : '已切换为仅本地处理', 'info'); });

  $('#test-gemini')?.addEventListener('click', async (e) => {
    const key = $('#key-gemini')?.value.trim(); if (key) KeyStore.set('gemini', key);
    SETTINGS.geminiModel = $('#gemini-model')?.value.trim() || SETTINGS.geminiModel;
    SETTINGS.geminiEndpoint = $('#gemini-endpoint')?.value.trim() || SETTINGS.geminiEndpoint; saveSettings(SETTINGS);
    const btn = e.currentTarget; const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
    try {
      const r = await OcrProviders.testGemini({ model: SETTINGS.geminiModel });
      if (r.ok) {
        OCRV.testMsg = `连接成功：模型“${r.model}”已用真实图片验证可调用（${r.elapsedMs} ms）；列表中共 ${r.count} 个模型。`;
        toast('Gemini 连接成功', 'ok');
      } else {
        OCRV.testMsg = r.error + (r.suggestion ? `　建议改用：${r.suggestion}（可在设置页一键切换）` : '');
        toast('连接失败：模型不可调用', 'bad');
      }
    } catch (err) { OCRV.testMsg = err.message; toast('连接失败', 'bad'); }
    btn.disabled = false; btn.innerHTML = old; renderRoute();
  });
  $('#clear-gemini')?.addEventListener('click', () => { KeyStore.clear('gemini'); OCRV.testMsg = '已清除本次会话的 Gemini 密钥。'; toast('密钥已清除', 'ok'); renderRoute(); });
  $('#test-paddle')?.addEventListener('click', async (e) => {
    SETTINGS.paddleUrl = $('#paddle-url')?.value.trim() || SETTINGS.paddleUrl; saveSettings(SETTINGS);
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const r = await OcrProviders.testPaddle();
      OCRV.testMsg = r.note || '本地服务可访问。请确认它接受字段名为 file 的图片，并返回 JSON。';
      toast('本地服务已连接', 'ok');
    } catch (err) { OCRV.testMsg = err.message; toast('未连接', 'bad'); }
    btn.disabled = false; renderRoute();
  });
  $('#clear-space')?.addEventListener('click', () => { KeyStore.clear('ocrspace'); toast('已清除 OCR.space 密钥', 'ok'); renderRoute(); });
  $('#test-space')?.addEventListener('click', async (e) => {
    const k = $('#key-space')?.value.trim(); if (k) KeyStore.set('ocrspace', k);
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const r = await OcrProviders.testSpace();
      OCRV.testMsg = `连接成功，测试图片识别结果：“${r.text.slice(0, 40) || '（空）'}”。这会消耗一次免费调用。`;
      toast('OCR.space 连接成功', 'ok');
    } catch (err) { OCRV.testMsg = err.message; toast('连接失败', 'bad'); }
    btn.disabled = false; renderRoute();
  });
  $('#key-space')?.addEventListener('change', e => KeyStore.set('ocrspace', e.target.value.trim()));
  $('#key-gemini')?.addEventListener('change', e => KeyStore.set('gemini', e.target.value.trim()));
  $('#gemini-model')?.addEventListener('change', e => { SETTINGS.geminiModel = e.target.value.trim(); saveSettings(SETTINGS); });
  $('#gemini-endpoint')?.addEventListener('change', e => { SETTINGS.geminiEndpoint = e.target.value.trim(); saveSettings(SETTINGS); });
  $('#save-prompt')?.addEventListener('click', () => { SETTINGS.handwritingPrompt = $('#ocr-prompt').value; saveSettings(SETTINGS); toast('提示词已保存', 'ok'); });
  $('#bridge-copy')?.addEventListener('click', () => { copyText(SETTINGS.handwritingPrompt); toast('提示词已复制，粘贴到外部网页即可', 'ok'); });
  $('#bridge-open')?.addEventListener('click', () => window.open('https://aistudio.google.com/prompts/new_chat', '_blank', 'noopener'));
  const bt = $('#bridge-text'); if (bt) bt.addEventListener('input', () => { OCRV.bridgeText = bt.value; });
  $('#bridge-parse')?.addEventListener('click', () => {
    const text = OCRV.bridgeText.trim();
    if (!text) { toast('先粘贴外部识别结果', 'warn'); return; }
    let items = normalizeOcrItems(text);
    if (!items.length) { toast('无法解析，请检查格式', 'bad'); return; }
    items = items.map(it => ({ ...it, confirmed: !(it.needsReview || it.confidence < 0.75), source: 'bridge' }));
    const need = items.filter(x => !x.confirmed).length;
    if (need) toast(`${need} 条低置信度结果需逐项确认后才会计分`, 'warn', 4500);
    if (items.every(it => !it.qno)) items = assignSequentialQnos(items);
    OCRV.items = items; OCRV.stage = 'confirm'; renderRoute();
  });
  const mt = $('#manual-text'); if (mt) mt.addEventListener('input', () => { OCRV.manualText = mt.value; });
  $('#manual-parse')?.addEventListener('click', () => {
    const text = OCRV.manualText.trim();
    if (!text) { toast('先输入答案', 'warn'); return; }
    let items = parseNumberedText(text, { confidence: 1 }).map(it => ({ ...it, confirmed: true, source: 'manual' }));
    if (items.every(it => !it.qno)) items = assignSequentialQnos(items);
    OCRV.items = items; OCRV.stage = 'confirm'; renderRoute();
  });
  /* ---------- 硅基流动配置 ---------- */
  const saveSf = () => {
    const k = $('#key-siliconflow')?.value.trim(); if (k) KeyStore.set('siliconflow', k);
    saveSettings({
      siliconflowEndpoint: $('#sf-endpoint')?.value.trim() || SETTINGS.siliconflowEndpoint,
      siliconflowModel: $('#sf-model')?.value.trim() || SETTINGS.siliconflowModel,
      siliconflowProxyUrl: ($('#sf-proxy')?.value.trim() || ''),
      siliconflowTimeoutMs: +($('#sf-timeout')?.value || SETTINGS.siliconflowTimeoutMs),
      siliconflowRetries: +($('#sf-retries')?.value || SETTINGS.siliconflowRetries)
    });
    return true;
  };
  $('#save-sf')?.addEventListener('click', () => { saveSf(); toast('硅基流动配置已保存', 'ok'); renderRoute(); });
  $('#clear-sf')?.addEventListener('click', () => { KeyStore.clear('siliconflow'); OCRV.sfCors = null; OCRV.sfModels = null; toast('已清除本次会话的硅基流动 Key', 'ok'); renderRoute(); });
  $('#test-sf-cors')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = '实测中…';
    try {
      saveSf();
      const r = await probeSiliconFlowCors();
      OCRV.sfCors = r;
      const ok = r.post && r.post.readable && r.post.status >= 200 && r.post.status < 300;
      tbRecordEngineCheck('siliconflow', ok, 'CORS ' + r.verdict + ' · POST ' + (r.post.readable ? r.post.status : r.post.error));
      toast(r.post.readable ? 'CORS 可读：' + r.conclusion : 'CORS 被拦/不可达，见下方原文', r.post.readable ? 'ok' : 'warn', 6000);
    } catch (err) { OCRV.sfMsg = 'CORS 实测失败：' + err.message; }
    finally { btn.disabled = false; btn.textContent = 'CORS 实测（最小请求）'; renderRoute(); }
  });
  $('#test-sf-models')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = '拉取中…';
    try {
      saveSf();
      const r = await sfListVisionModels();
      OCRV.sfModelMeta = r;
      OCRV.sfModels = r.all.map(m => m.id);
      OCRV.sfMsg = `真实模型列表：共 ${r.total} 个，可聊天视觉 ${r.chatVision.length} 个，已排除纯文本 ${r.textOnly.length} 个、非聊天视觉 ${r.nonChatVision.length} 个`;
      if (!SETTINGS.siliconflowModel && r.chatVision.length) {
        saveSettings({ siliconflowModel: r.chatVision[0].id });
        OCRV.sfMsg += `；已预选 ${r.chatVision[0].id}，请自行确认`;
      }
      tbRecordEngineCheck('siliconflow', true, '模型列表可读，可聊天视觉 ' + r.chatVision.length + '/' + r.total);
      toast('模型列表已拉取：可聊天视觉 ' + r.chatVision.length + ' 个', 'ok');
    } catch (err) { OCRV.sfModelMeta = null; OCRV.sfModels = null; OCRV.sfMsg = '拉取失败（可手填模型名）：' + err.message; toast('拉取失败，可手填模型名', 'warn', 5000); }
    finally { btn.disabled = false; btn.textContent = '拉取真实模型列表'; renderRoute(); }
  });
  $('#sf-model-apply')?.addEventListener('click', () => {
    const v = $('#sf-model-select')?.value;
    if (!v) return;
    saveSettings({ siliconflowModel: v }); toast('已选择模型：' + v, 'ok'); renderRoute();
  });
  $('#test-sf-model')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = '测试中…';
    try {
      saveSf();
      const model = SETTINGS.siliconflowModel;
      const r = await sfTestModel(model);
      OCRV.sfMsg = `模型可用：${model} · HTTP ${r.status} · ${r.elapsedMs} ms · 回复「${String(r.text).slice(0, 40)}」`;
      toast('模型真实调用成功', 'ok');
    } catch (err) { OCRV.sfMsg = '模型测试失败：' + err.message; toast('模型测试失败', 'bad', 5000); }
    finally { btn.disabled = false; btn.textContent = '测试当前模型'; renderRoute(); }
  });

  /* ---------- 高级选项 ---------- */
  const advSave = (patch) => { saveSettings(patch); renderRoute(); };
  $('#adv-local-only')?.addEventListener('change', e => { saveSettings({ localOnly: e.target.checked }); toast(e.target.checked ? '已开启纯本地模式：云端调用会被拒绝' : '已关闭纯本地模式', 'info'); renderRoute(); });
  $('#adv-cloud')?.addEventListener('change', e => advSave({ allowCloudUpload: e.target.checked }));
  $('#adv-cache')?.addEventListener('change', e => advSave({ ocrCacheEnabled: e.target.checked }));
  $('#adv-chain')?.addEventListener('change', e => advSave({ ocrFallbackChain: e.target.value.split(/[,，\s]+/).filter(Boolean) }));
  $('#adv-cloud-fallback')?.addEventListener('change', e => advSave({ ocrAllowCloudFallback: e.target.checked }));
  $('#adv-budget')?.addEventListener('change', e => advSave({ siliconflowBudgetTokens: +e.target.value }));
  $('#adv-price-in')?.addEventListener('change', e => advSave({ siliconflowPriceIn: +e.target.value }));
  $('#adv-price-out')?.addEventListener('change', e => advSave({ siliconflowPriceOut: +e.target.value }));
  $('#adv-threshold')?.addEventListener('change', e => advSave({ ocrConfidenceThreshold: +e.target.value }));
  $('#adv-pp-rotate')?.addEventListener('change', e => advSave({ ocrPreprocess: { ...SETTINGS.ocrPreprocess, rotate: +e.target.value } }));
  ['deshadow', 'binarize', 'perspective', 'columns'].forEach(k => {
    $('#adv-pp-' + k)?.addEventListener('change', e => advSave({ ocrPreprocess: { ...SETTINGS.ocrPreprocess, [k]: e.target.checked } }));
  });
  $('#adv-cache-clear')?.addEventListener('click', () => { OcrCache.clear(); toast('缓存已清空', 'ok'); renderRoute(); });
  $('#adv-prompt-key')?.addEventListener('change', e => advSave({ promptActive: e.target.value }));
  $('#adv-prompt-save')?.addEventListener('click', () => {
    const key = SETTINGS.promptActive;
    const text = ($('#adv-prompt-text')?.value || '').trim();
    if (!text) { toast('模板不能为空', 'warn'); return; }
    const hist = (SETTINGS.promptHistory || []).slice(-19);
    hist.push({ id: 'ph-' + Date.now().toString(36), at: Date.now(), key, text: SETTINGS.promptTemplates[key] || '', note: '保存新版本前的旧内容' });
    const tpl = { ...SETTINGS.promptTemplates, [key]: text };
    saveSettings({ promptTemplates: tpl, promptHistory: hist });
    toast('模板已保存为新版本', 'ok'); renderRoute();
  });
  $('#adv-prompt-rollback')?.addEventListener('click', () => {
    const hist = (SETTINGS.promptHistory || []).slice();
    const last = hist.pop(); if (!last) { toast('没有可回滚的版本', 'warn'); return; }
    saveSettings({ promptTemplates: { ...SETTINGS.promptTemplates, [last.key]: last.text }, promptHistory: hist });
    toast('已回滚上一版模板', 'ok'); renderRoute();
  });

  /* ---------- 双引擎对比 ---------- */
  $('#cmp-run')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = '对比中…';
    try { await runCompare($('#cmp-a')?.value || 'gemini', $('#cmp-b')?.value || 'siliconflow'); }
    finally { btn.disabled = false; btn.textContent = '运行对比'; }
  });
  $$('[data-cmp-adopt]').forEach(b => b.addEventListener('click', () => {
    const side = b.dataset.cmpAdopt; const x = OCRV.compare && OCRV.compare[side];
    if (!x || !x.items || !x.items.length) { toast('该侧没有可用结果', 'warn'); return; }
    OCRV.items = x.items.map(it => ({ ...it, confirmed: false }));
    OCRV.raw = x.raw || '';
    OCRV.stage = 'confirm';
    toast('已采用 ' + x.provider + ' 的结果，仍需逐题确认', 'ok');
    renderRoute();
  }));

  $('#ocr-run')?.addEventListener('click', runOcr);
}

async function handleOcrFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  for (const f of files) {
    if (f.size > 15 * 1024 * 1024) { toast(`${f.name} 超过 15MB，已跳过`, 'bad'); continue; }
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
      if (OCRV.pages.length >= 6) { toast('一次最多 6 页，请分批处理', 'warn'); break; }
      toast('正在解析 PDF…', 'info');
      try {
        const pages = await loadPdfPages(f);
        pages.slice(0, Math.max(0, 8 - OCRV.pages.length)).forEach(p => OCRV.pages.push(p));
      } catch (e) { toast(e.message + '。可把 PDF 截图后再上传。', 'bad', 5000); }
      continue;
    }
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(f.type) && !/\.(jpe?g|png|webp)$/i.test(f.name)) { toast(`${f.name} 不是支持的图片格式`, 'bad'); continue; }
    if (OCRV.pages.length >= 8) { toast('一次最多 8 张图片，请分批处理', 'warn'); break; }
    const dataUrl = await readAsDataURL(f);
    OCRV.pages.push({ name: f.name, dataUrl, source: 'upload' });
  }
  OCRV.active = Math.max(0, OCRV.pages.length - 1);
  OCRV.error = '';
  renderRoute();
}

async function handleImgTool(tool) {
  if (!OCRV.pages.length) { toast('先上传图片', 'warn'); return; }
  const p = OCRV.pages[OCRV.active];
  try {
    if (tool === 'rotL' || tool === 'rotR') {
      p.dataUrl = await IMG.rotate(p.dataUrl, tool === 'rotR' ? 90 : -90);
      renderRoute();
    } else if (tool === 'crop') openPerspectiveModal();
    else if (tool === 'edge') {
      const corners = await IMG.autoEdge(p.dataUrl);
      if (!corners) { toast('没有找到明显的纸张边界，请手动裁切', 'warn'); return; }
      openPerspectiveModal(corners);
    } else if (tool === 'adjust') openAdjustModal();
    else if (tool === 'zoomIn' || tool === 'zoomOut' || tool === 'zoomReset') {
      OCRV.zoom = tool === 'zoomReset' ? 1 : clamp((OCRV.zoom || 1) + (tool === 'zoomIn' ? 0.25 : -0.25), 0.5, 2.5);
      renderRoute();
    }
  } catch (e) { toast('处理失败：' + e.message, 'bad'); }
}

function openPerspectiveModal(initialCorners) {
  const p = OCRV.pages[OCRV.active];
  let corners = initialCorners || [{ x: .06, y: .06 }, { x: .94, y: .06 }, { x: .94, y: .94 }, { x: .06, y: .94 }];
  const host = openModal({
    title: '裁切与透视矫正',
    wide: true,
    body: `<div class="small muted" style="margin-bottom:8px">拖动四个角，让它们贴住纸张四角。只做矩形裁切时，把四个角拉成矩形即可。</div>
      <div id="persp-wrap" style="position:relative;display:inline-block;max-width:100%;line-height:0;background:var(--surface-3);border-radius:8px;overflow:hidden">
        <img id="persp-img" src="${safeImg(p.dataUrl)}" style="max-width:100%;max-height:58vh;display:block;user-select:none;-webkit-user-drag:none">
        ${corners.map((c, i) => `<div class="persp-handle" data-h="${i}" style="position:absolute;width:22px;height:22px;border-radius:50%;background:var(--accent);border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);transform:translate(-50%,-50%);cursor:grab;left:${c.x * 100}%;top:${c.y * 100}%;touch-action:none"></div>`).join('')}
        <svg style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none" viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="${corners.map(c => `${c.x * 100},${c.y * 100}`).join(' ')}" fill="rgba(47,107,255,.12)" stroke="var(--accent)" stroke-width=".5"/></svg>
      </div>`,
    footer: `<button class="btn" id="persp-reset">重置</button><span class="spacer"></span><button class="btn" data-modal-close>取消</button><button class="btn primary" id="persp-apply">应用</button>`
  });
  const wrap = $('#persp-wrap', host), img = $('#persp-img', host);
  const svg = $('svg', wrap);
  const redraw = () => {
    $$('.persp-handle', wrap).forEach((h, i) => { h.style.left = corners[i].x * 100 + '%'; h.style.top = corners[i].y * 100 + '%'; });
    svg.innerHTML = `<polygon points="${corners.map(c => `${c.x * 100},${c.y * 100}`).join(' ')}" fill="rgba(47,107,255,.12)" stroke="var(--accent)" stroke-width=".5"/>`;
  };
  $$('.persp-handle', wrap).forEach(h => {
    h.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const idx = +h.dataset.h;
      const move = (ev) => {
        const r = img.getBoundingClientRect();
        corners[idx] = { x: clamp((ev.clientX - r.left) / r.width, 0, 1), y: clamp((ev.clientY - r.top) / r.height, 0, 1) };
        redraw();
      };
      const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); };
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
    });
  });
  $('#persp-reset', host).addEventListener('click', () => { corners = [{ x: .06, y: .06 }, { x: .94, y: .06 }, { x: .94, y: .94 }, { x: .06, y: .94 }]; redraw(); });
  $('#persp-apply', host).addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> 处理中';
    try {
      const out = await IMG.perspective(p.dataUrl, corners);
      p.dataUrl = out; closeModal(); toast('已应用裁切/透视矫正', 'ok'); renderRoute();
    } catch (err) { toast(err.message, 'bad'); btn.disabled = false; btn.textContent = '应用'; }
  });
}

function openAdjustModal() {
  const p = OCRV.pages[OCRV.active];
  const host = openModal({
    title: '亮度与对比度',
    body: `<div class="img-viewer" style="min-height:200px"><img id="adj-img" src="${safeImg(p.dataUrl)}" style="max-height:46vh"></div>
      <div class="field" style="margin-top:14px"><label>亮度 <span id="adj-bval" class="mono">1.00</span></label><input type="range" id="adj-b" min="0.5" max="1.8" step="0.05" value="1" style="width:100%"></div>
      <div class="field" style="margin-top:8px"><label>对比度 <span id="adj-cval" class="mono">1.00</span></label><input type="range" id="adj-c" min="0.5" max="2.2" step="0.05" value="1.2" style="width:100%"></div>`,
    footer: `<button class="btn" id="adj-reset">重置</button><span class="spacer"></span><button class="btn" data-modal-close>取消</button><button class="btn primary" id="adj-apply">应用</button>`
  });
  const b = $('#adj-b', host), c = $('#adj-c', host), img = $('#adj-img', host);
  const upd = () => {
    $('#adj-bval', host).textContent = (+b.value).toFixed(2);
    $('#adj-cval', host).textContent = (+c.value).toFixed(2);
    img.style.filter = `brightness(${b.value}) contrast(${c.value})`;
  };
  b.addEventListener('input', upd); c.addEventListener('input', upd); upd();
  $('#adj-reset', host).addEventListener('click', () => { b.value = 1; c.value = 1.2; upd(); });
  $('#adj-apply', host).addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      p.dataUrl = await IMG.adjust(p.dataUrl, +b.value, +c.value);
      closeModal(); toast('已应用亮度/对比度', 'ok'); renderRoute();
    } catch (err) { toast('处理失败', 'bad'); }
  });
}

function ocrPromptText() {
  return SETTINGS.handwritingPrompt || DEFAULT_SETTINGS.handwritingPrompt;
}

async function ocrRunProvider(provider, pages, prompt, onProgress) {
  if (provider === 'gemini') return OcrProviders.recognizeGemini(pages, prompt, onProgress);
  if (provider === 'paddle') return OcrProviders.recognizePaddle(pages, prompt, onProgress);
  if (provider === 'space') return OcrProviders.recognizeSpace(pages, prompt, onProgress);
  if (provider === 'siliconflow') return recognizeSiliconFlow(pages, prompt, onProgress);
  throw new Error('该识别方式不支持自动调用');
}

async function runCompare(a, b) {
  if (!OCRV.pages.length) { toast('先上传图片再做对比', 'warn'); return; }
  if (a === b) { toast('请选择两个不同的引擎', 'warn'); return; }
  OCRV.busy = true; renderRoute();
  try {
    const prompt = tbPromptPack();
    const pages = await tbPreprocessPages(OCRV.pages, SETTINGS.ocrPreprocess);
    const run = async (p) => {
      try {
        const r = await ocrRunProvider(p, pages, prompt.text, () => { });
        const items = (r.items || []).map((it, i) => ({ ...it, qno: it.qno || i + 1 }));
        return { provider: p, items, raw: r.raw || '', usage: r.usage || null, model: r.model || '', error: '' };
      } catch (e) { return { provider: p, items: [], raw: '', usage: null, model: '', error: e.message }; }
    };
    const [ra, rb] = await Promise.all([run(a), run(b)]);
    OCRV.compare = {
      a: ra, b: rb,
      diff: tbDiffLines(ra.items.map(i => i.text).join('\n'), rb.items.map(i => i.text).join('\n')),
      promptVersion: prompt.version, at: Date.now()
    };
    toast('对比完成：A ' + ra.items.length + ' 条 / B ' + rb.items.length + ' 条', 'ok');
  } finally { OCRV.busy = false; renderRoute(); }
}

async function runOcr() {
  if (OCRV.busy) return;
  const gk = $('#key-gemini')?.value.trim(); if (gk) KeyStore.set('gemini', gk);
  const sk = $('#key-space')?.value.trim(); if (sk) KeyStore.set('ocrspace', sk);
  const sfk = $('#key-siliconflow')?.value.trim(); if (sfk) KeyStore.set('siliconflow', sfk);
  const provider = OCRV.provider;
  if (provider !== 'manual' && !OCRV.pages.length) { toast('请先上传作业照片，或切换到“纯手动录入”', 'warn'); return; }
  if (!currentAssignment()) { toast('请先选择一套试卷或填写答案表，否则无法批改', 'warn'); return; }
  const cloudName = { gemini: 'Google Gemini', siliconflow: '硅基流动（api.siliconflow.cn）', space: 'OCR.space' };
  if (cloudName[provider] && SETTINGS.allowCloudUpload) {
    const ok = await confirmDialog(`接下来会把 ${OCRV.pages.length} 张图片发送到 ${cloudName[provider]} 进行识别。图片可能包含你的手写内容。是否继续？`, { okText: '同意并识别', title: '确认发送图片' });
    if (!ok) return;
  }
  if (cloudName[provider] && SETTINGS.localOnly) { OCRV.error = '当前为纯本地模式，已拒绝云端调用。请改用 PaddleOCR / 手动录入，或关闭纯本地模式。'; toast(OCRV.error, 'warn', 5000); renderRoute(); return; }
  if (provider === 'manual') { toast('手动模式：请在下方输入识别结果后进入确认页', 'info'); return; }
  if (provider === 'bridge') { toast('外部桥接：请复制提示词，在外部网页识别后粘贴结果', 'info'); return; }
  const budget = OcrBudget.status();
  if (!budget.ok) { OCRV.error = `已达今日预算上限（${budget.limit} tokens），已停止调用。`; toast(OCRV.error, 'warn', 5000); renderRoute(); return; }
  OCRV.busy = true; OCRV.error = ''; OCRV.progress = '准备中…'; renderRoute();
  const setProgress = (t) => { OCRV.progress = t; const el = $('#ocr-progress'); if (el) el.textContent = t; };
  try {
    const pack = tbPromptPack();
    const prepared = await tbPreprocessPages(OCRV.pages, SETTINGS.ocrPreprocess);
    OCRV.preprocessNotes = [...new Set(prepared.flatMap(x => x.notes))];
    setProgress(`预处理完成：${prepared.length} 张待发送 · 模板 ${pack.version}`);
    const chain = [provider, ...(SETTINGS.ocrFallbackChain || []).filter(x => x !== provider)];
    const fb = await tbOcrWithFallback({
      providers: chain,
      run: async p => {
        const r = await ocrRunProvider(p, prepared, pack.text, setProgress);
        r.promptVersion = pack.version;
        r.provider = p;
        return r;
      }
    });
    if (!fb.ok) {
      const errs = fb.attempts.filter(a => a.error).map(a => a.provider + ': ' + a.error);
      const skips = fb.attempts.filter(a => a.skipped).map(a => a.provider + ': ' + a.skipped);
      throw new Error(errs[0] || skips[0] || '识别失败');
    }
    const result = fb.result;
    let items = result.items || [];
    /* 按栏裁切后 prepared 会多于原页；把结果的页号映射回原页 */
    items.forEach(it => {
      const idx = (+it.page || 1) - 1;
      const src = prepared[idx];
      it.page = src ? src.sourcePage : (it.page || 1);
      if (src && src.column) it.column = src.column;
    });
    if (items.every(it => !it.qno)) items = assignSequentialQnos(items);
    const th = +SETTINGS.ocrConfidenceThreshold || 0.8;
    items = items.map(it => ({ ...it, needsReview: !!it.needsReview || (it.confidence != null && +it.confidence < th) }));
    OCRV.items = items.map(it => ({ ...it, confirmed: false }));
    OCRV.raw = result.raw || '';
    OCRV.lastUnified = tbToUnified(result, { provider: fb.provider, promptVersion: pack.version });
    OCRV.progress = `识别完成：${items.length} 条 · ${fb.provider} · 模板 ${pack.version}` + (result.cacheHits ? ` · 缓存命中 ${result.cacheHits}` : '');
    OCRV.stage = 'confirm';
    if (fb.attempts.length > 1) toast('降级链：' + fb.attempts.map(a => a.provider + (a.skipped ? '(跳过)' : a.ok ? '(成功)' : '(失败)')).join(' → '), 'warn', 6000);
    if (result.warning) toast(result.warning, 'warn', 5000);
    renderRoute();
  } catch (e) {
    OCRV.error = e.message;
    OCRV.progress = '';
    toast('识别失败', 'bad');
    renderRoute();
  } finally {
    OCRV.busy = false;
  }
}

/* ---------------- 确认页 ---------------- */
function renderOcrConfirm() {
  const a = currentAssignment();
  const items = OCRV.items;
  const confirmed = items.filter(x => x.confirmed).length;
  const low = items.filter(x => x.confidence < 0.75 || x.needsReview).length;
  const covered = new Set(items.map(x => x.qno).filter(Boolean));
  const missing = a ? (a.items || []).filter(x => !covered.has(x.no)) : [];
  return `
  ${pageHead('确认识别结果', '逐题核对。低置信度内容不会被自动猜成正确答案；确认前不会判分。', `
    <button class="btn ghost" id="ocr-back">${icon('chevronLeft')} 返回上传</button>
    <button class="btn primary" id="ocr-grade">${icon('check')} 确认并批改</button>`)}
  <div class="row wrap" style="margin-bottom:12px;gap:8px">
    <span class="badge info">共 ${items.length} 条</span>
    <span class="badge ${confirmed === items.length ? 'ok' : 'warn'}">已确认 ${confirmed}</span>
    ${low ? `<span class="badge warn">${low} 条低置信度</span>` : ''}
    ${a ? `<span class="badge">任务 ${esc(a.taskId)} · ${a.items.length} 题</span>` : ''}
    ${missing.length ? `<span class="badge bad">缺少 ${missing.length} 题</span>` : ''}
  </div>
  <div class="split">
    <div class="stack sticky-img">
      <div class="card">
        <div class="card-h"><h3>原始手写</h3>${OCRV.pages.length > 1 ? `<select class="select sm" id="confirm-page" style="width:auto">${OCRV.pages.map((p, i) => `<option value="${i}" ${OCRV.active === i ? 'selected' : ''}>第 ${i + 1} 页</option>`).join('')}</select>` : `<span class="small muted">第 1 页</span>`}</div>
        <div class="card-b">
          ${OCRV.pages.length ? `<div class="img-viewer"><img src="${safeImg(OCRV.pages[OCRV.active].dataUrl)}" alt="手写作业"></div>` : `<div class="empty">${icon('file')}<div class="empty-title">无图片</div><div class="small">当前是手动/桥接识别</div></div>`}
          <div class="hint" style="margin-top:8px">对照左侧原始图片检查右侧文本。特别留意 a/o、i/l、u/v、m/n。</div>
        </div>
      </div>
      <div class="card">
        <div class="card-b">
          <div class="row wrap" style="gap:8px">
            <button class="btn sm" id="ocr-renumber">按行号重排</button>
            <button class="btn sm" id="ocr-reconfirm-all">全部确认</button>
            <button class="btn sm ghost" id="ocr-add-item">补充一条</button>
          </div>
          ${missing.length ? `<div class="hr"></div><div class="small"><b>任务中未被识别到的题号：</b><div class="chip-row" style="margin-top:6px">${missing.map(m => `<button class="chip" data-ocr-add-missing="${m.no}">+ 第 ${m.no} 题</button>`).join('')}</div></div>` : ''}
          ${OCRV.raw ? `<div class="hr"></div><details><summary class="small" style="cursor:pointer">查看原始返回</summary><pre class="mono tiny" style="max-height:200px;overflow:auto;white-space:pre-wrap;background:var(--surface-2);padding:8px;border-radius:7px">${esc(OCRV.raw.slice(0, 4000))}</pre></details>` : ''}
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-h"><h3>识别文本</h3><span class="small muted">可直接修改</span></div>
      <div class="card-b" style="padding-top:4px">
        ${items.length ? items.map((it, i) => `<div class="ocr-item ${it.confidence < .75 ? 'low' : ''} ${it.confirmed ? 'confirmed' : ''}" data-ocr-row="${i}">
          <div class="ocr-no">${it.confirmed ? '✓' : i + 1}</div>
          <div>
            <div class="row" style="gap:7px;align-items:flex-start">
              <input class="input sm mono" data-ocr-qno="${i}" style="width:62px" type="number" min="1" value="${esc(it.qno || '')}" placeholder="题号" aria-label="题号">
              <input class="input" data-ocr-text="${i}" value="${esc(it.text)}" placeholder="识别文本" autocomplete="off" spellcheck="false">
              <button class="btn sm ghost" data-ocr-del="${i}" title="删除这条">${icon('trash')}</button>
            </div>
            <div class="row wrap" style="margin-top:6px;gap:8px">
              <span class="tiny muted">置信度 <span class="conf-bar ${it.confidence < .5 ? 'low' : it.confidence < .78 ? 'mid' : ''}"><i style="width:${Math.round(it.confidence * 100)}%"></i></span> ${it.confidence ? Math.round(it.confidence * 100) + '%' : '未知'}</span>
              ${it.source === 'manual' ? '<span class="badge info">人工录入</span>' : (it.needsReview || it.confidence < .75 ? '<span class="badge warn">需核对</span>' : '<span class="badge ok">高置信</span>')}
              ${it.uncertainCharacters?.length ? `<span class="tiny muted">可能混淆：${esc(it.uncertainCharacters.join('、'))}</span>` : ''}
              ${(it.alternatives || []).length ? `<span class="tiny muted">候选：${esc(it.alternatives.slice(0, 3).join(' / '))}</span>` : ''}
            </div>
            ${a && it.qno && ocrQuestionPrompt(a, it.qno) ? `<div class="tiny muted" style="margin-top:5px">对应题目：${esc(ocrQuestionPrompt(a, it.qno))}</div>` : ''}
            <div class="row wrap" style="margin-top:6px;gap:10px">
              <label class="check"><input type="checkbox" data-ocr-confirm="${i}" ${it.confirmed ? 'checked' : ''}><span class="tiny">确认这是我写的内容</span></label>
              ${it.qno && a ? `<span class="tiny muted">→ 第 ${it.qno} 题答案</span>` : `<span class="tiny" style="color:var(--amber)">未匹配题号</span>`}
            </div>
          </div>
        </div>`).join('') : `<div class="empty">${icon('file')}<div class="empty-title">没有识别结果</div><div class="small">返回上传页重试，或手动补充一条。</div></div>`}
      </div>
    </div>
  </div>`;
}

function mountOcrConfirm() {
  const pageSel = $('#confirm-page');
  if (pageSel) pageSel.addEventListener('change', () => { OCRV.active = +pageSel.value; renderRoute(); });
  $('#ocr-back')?.addEventListener('click', () => { OCRV.stage = 'setup'; renderRoute(); });
  $$('[data-ocr-text]').forEach(inp => inp.addEventListener('input', () => {
    const i = +inp.dataset.ocrText; const it = OCRV.items[i];
    if (it.ocrText == null) it.ocrText = it.text;
    it.text = inp.value; it.edited = true;
    if ((it.text || '').trim() !== (it.ocrText || '').trim()) {
      // 人工改写过即视为已核对，不再用原 OCR 置信度把本题降级为“待核对”
      it.confidence = 1; it.needsReview = false; it.humanCorrected = true;
    }
  }));
  $$('[data-ocr-qno]').forEach(inp => inp.addEventListener('change', () => {
    const i = +inp.dataset.ocrQno;
    const v = parseInt(inp.value, 10); OCRV.items[i].qno = Number.isFinite(v) && v > 0 ? v : null;
  }));
  $$('[data-ocr-confirm]').forEach(cb => cb.addEventListener('change', () => {
    const i = +cb.dataset.ocrConfirm; OCRV.items[i].confirmed = cb.checked;
    const row = cb.closest('.ocr-item'); row.classList.toggle('confirmed', cb.checked);
  }));
  $$('[data-ocr-del]').forEach(b => b.addEventListener('click', () => { OCRV.items.splice(+b.dataset.ocrDel, 1); renderRoute(); }));
  $('#ocr-renumber')?.addEventListener('click', () => { OCRV.items = OCRV.items.map((it, i) => ({ ...it, qno: i + 1 })); toast('已按当前顺序重排题号', 'ok'); renderRoute(); });
  $('#ocr-reconfirm-all')?.addEventListener('click', () => { OCRV.items.forEach(it => it.confirmed = true); toast('已全部标记为确认', 'ok'); renderRoute(); });
  $('#ocr-add-item')?.addEventListener('click', () => { OCRV.items.push({ qno: null, text: '', confidence: 1, needsReview: false, confirmed: true, source: 'manual', page: 1 }); renderRoute(); });
  $$('[data-ocr-add-missing]').forEach(b => b.addEventListener('click', () => {
    OCRV.items.push({ qno: +b.dataset.ocrAddMissing, text: '', confidence: 1, needsReview: false, confirmed: true, source: 'manual', page: 1 });
    renderRoute();
  }));
  $('#ocr-grade')?.addEventListener('click', doGradeOcr);
}

async function doGradeOcr() {
  const a = currentAssignment();
  if (!a) { toast('缺少任务与标准答案，无法批改', 'bad'); return; }
  if (!OCRV.items.length) { toast('没有可批改的识别结果', 'warn'); return; }
  const unconfirmed = OCRV.items.filter(x => !x.confirmed).length;
  if (unconfirmed) {
    const ok = await confirmDialog(`还有 ${unconfirmed} 条未确认。未确认的内容会标为“待确认”，不会计入正确率，也不会同步错题。继续批改？`, { okText: '继续批改' });
    if (!ok) return;
  }
  OCRV.report = gradeHomework(a, OCRV.items);
  OCRV.stage = 'report';
  renderRoute();
}

/* ---------------- 批改报告 ---------------- */
function statusMeta(s) {
  return {
    correct: ['ok', '✓', '正确'], variant: ['ok', '✓', '可接受变体'], wrong: ['bad', '×', '错误'],
    partial: ['bad', '×', '部分正确'], uncertain: ['warn', '?', '待核对'], unconfirmed: ['warn', '?', '未确认'],
    skipped: ['skip', '–', '未识别'], ocr_error: ['skip', '≈', 'OCR 误识别']
  }[s] || ['skip', '–', '—'];
}

function recomputeReport(r) {
  r.correct = r.rows.filter(x => x.status === 'correct' || x.status === 'variant').length;
  r.wrong = r.rows.filter(x => x.status === 'wrong' || x.status === 'partial').length;
  r.uncertain = r.rows.filter(x => x.status === 'uncertain' || x.status === 'unconfirmed').length;
  r.skipped = r.rows.filter(x => x.status === 'skipped').length;
  r.ocrErrors = r.rows.filter(x => x.status === 'ocr_error').length;
  const graded = r.correct + r.wrong;
  r.rate = graded ? r.correct / graded : 0;
  const w = r.rows.filter(x => x.type === 'word');
  r.spellingErrorRate = w.length ? w.filter(x => x.status === 'wrong' || x.status === 'partial').length / w.length : 0;
  r.reviewWords = r.rows.filter(x => ['wrong', 'partial', 'uncertain'].includes(x.status) && x.type === 'word').map(x => ({ answer: x.expected, wordId: x.refId, prompt: x.prompt, bookId: x.bookId, bookTitle: x.bookTitle, lessonId: x.lessonId, lessonTitle: x.lessonTitle }));
  r.reviewPhrases = r.rows.filter(x => ['wrong', 'partial', 'uncertain'].includes(x.status) && x.kind === 'phrase').map(x => ({ answer: x.expected, refId: x.refId, bookId: x.bookId, bookTitle: x.bookTitle, lessonId: x.lessonId, lessonTitle: x.lessonTitle }));
}

function renderOcrReport() {
  const r = OCRV.report; const a = currentAssignment();
  const archived = !!OCRV.homeworkId;
  return `
  ${pageHead('批改报告', `${esc(r.title || '')} · ${esc(r.taskId || '')} · ${fmtDate(r.createdAt, true)}`, `
    <button class="btn" id="ocr-print">${icon('printer')} 打印报告</button>
    <button class="btn" id="ocr-regrade">${icon('refresh')} 返回修改</button>
    <button class="btn primary" id="ocr-archive">${icon('check')} ${archived ? '保存修改' : '确认并归档'}</button>`)}
  <div class="grid g4" style="margin-bottom:16px">
    ${statCard('总题数', r.total, `正确 ${r.correct} · 错误 ${r.wrong}`, { icon: 'file' })}
    ${statCard('正确率', (r.correct + r.wrong) ? pct(r.rate) : '—', (r.correct + r.wrong) ? '已排除未确认与未识别' : '暂无可计分题目', { icon: 'target' })}
    ${statCard('待核对', r.uncertain, r.ocrErrors ? `另标记 ${r.ocrErrors} 条 OCR 误识别` : '低置信度需人工判断', { icon: 'alert' })}
    ${statCard('拼写错误率', pct(r.spellingErrorRate), '仅统计单词/词组拼写', { icon: 'edit' })}
  </div>
  <div class="card pad" style="margin-bottom:16px">
    <div class="row wrap" style="gap:10px">
      <span class="badge ok"><span class="dot"></span> 绿色：正确</span>
      <span class="badge bad"><span class="dot"></span> 红色：明确错误</span>
      <span class="badge warn"><span class="dot"></span> 黄色：可能有问题 / 需确认</span>
      <span class="badge muted"><span class="dot"></span> 灰色：无法识别 / 跳过</span>
      <span class="spacer"></span>
      <span class="small muted">错题只在确认属于知识错误后才同步到错题本。</span>
    </div>
  </div>
  <div class="card" style="margin-bottom:16px">
    <div class="card-h"><h3>逐题批改</h3><span class="small muted">${r.rows.length} 题</span></div>
    <div class="card-b" style="display:flex;flex-direction:column;gap:8px">
      ${r.rows.map((row, i) => {
        const [cls, mark, label] = statusMeta(row.status);
        return `<div class="result-row ${cls}" data-report-row="${i}">
          <div class="result-mark">${mark}</div>
          <div style="flex:1;min-width:0">
            <div class="row wrap" style="gap:8px">
              <b>第 ${row.no} 题</b><span class="badge ${cls === 'ok' ? 'ok' : cls === 'bad' ? 'bad' : cls === 'warn' ? 'warn' : 'muted'}">${label}</span>
              ${row.bookTitle ? `<span class="badge purple">${esc(row.lessonTitle || row.bookTitle)}</span>` : ''}
              ${row.ocrIssue ? '<span class="tiny" style="color:var(--amber)">OCR 低置信度</span>' : ''}
              ${row.override !== null && row.override !== undefined ? '<span class="tiny muted">已人工修正</span>' : ''}
            </div>
            <div class="small" style="margin-top:3px;color:var(--text-2)">题目：${esc(row.prompt || '—')}</div>
            <div class="row wrap" style="gap:14px;margin-top:3px;font-size:12.5px">
              <span>标准答案：<b class="en">${esc(row.expected)}</b></span>
              <span>识别/确认：<span class="en" style="color:${row.status === 'wrong' || row.status === 'partial' ? 'var(--red)' : 'var(--text)'}">${esc(row.recognized || '（空）')}</span></span>
            </div>
            ${(row.status === 'wrong' || row.status === 'partial') && row.recognized && (row.type === 'word' || row.type === 'sentence')
              ? (GRADING.damerau(row.expected, row.recognized) <= 4
                ? `<div class="answer-diff" style="margin-top:3px">差异：${GRADING.diffHtml(row.expected, row.recognized)}</div>`
                : `<div class="tiny muted" style="margin-top:3px">与标准答案差异较大，未逐字标注。</div>`)
              : ''}
            ${row.notes?.length ? `<div class="tiny muted" style="margin-top:3px">${esc(row.notes.join('；'))}</div>` : ''}
            ${row.errors?.length ? `<div class="tiny" style="margin-top:2px;color:var(--text-2)">${row.errors.map(e => `<b>${esc(e.type)}</b> ${esc(e.detail)}`).join(' · ')}</div>` : ''}
            ${row.status === 'uncertain' || row.status === 'unconfirmed' ? `<div class="row wrap" style="margin-top:7px;gap:6px">
              <span class="tiny muted">请判断：</span>
              <button class="btn sm" data-judge="knowledge" data-row="${i}">这是我写错了</button>
              <button class="btn sm ghost" data-judge="ocr" data-row="${i}">这是 OCR 认错了</button>
            </div>` : ''}
          </div>
        </div>`;
      }).join('')}
    </div>
  </div>
  ${r.extras?.length ? `<div class="card pad" style="margin-bottom:16px"><h3>未匹配的识别结果</h3><div class="small muted" style="margin-top:4px">这些内容没有对应题号，未计入成绩：${r.extras.map(x => esc(x.text)).join(' / ')}</div></div>` : ''}
  <div class="grid g2">
    <div class="card">
      <div class="card-h"><h3>需要复习的单词</h3><span class="badge ${r.reviewWords.length ? 'warn' : 'ok'}">${r.reviewWords.length}</span></div>
      <div class="card-b">${r.reviewWords.length ? `<div class="chip-row">${r.reviewWords.map(w => `<span class="chip static en">${esc(w.answer)}</span>`).join('')}</div>` : `<div class="small muted">本份作业没有需要复习的单词。</div>`}</div>
    </div>
    <div class="card">
      <div class="card-h"><h3>需要复习的词组</h3><span class="badge ${r.reviewPhrases.length ? 'warn' : 'ok'}">${r.reviewPhrases.length}</span></div>
      <div class="card-b">${r.reviewPhrases.length ? `<div class="chip-row">${r.reviewPhrases.map(w => `<span class="chip static en">${esc(w.answer)}</span>`).join('')}</div>` : `<div class="small muted">本份作业没有需要复习的词组。</div>`}</div>
    </div>
  </div>
  <div class="row" style="justify-content:space-between;margin-top:16px;flex-wrap:wrap;gap:8px">
    <button class="btn" data-nav="#/history">${icon('history')} 历史作业</button>
    <div class="btn-row">
      <button class="btn" data-nav="#/paper">再生成一套</button>
      <button class="btn primary" id="ocr-archive-2">${archived ? '保存修改' : '确认并归档'}</button>
    </div>
  </div>`;
}

function mountOcrReport() {
  const r = OCRV.report;
  $$('[data-judge]').forEach(b => b.addEventListener('click', () => {
    const row = r.rows[+b.dataset.row];
    if (b.dataset.judge === 'knowledge') {
      row.status = row.recognized ? 'wrong' : 'skipped';
      row.knowledgeError = true; row.confirmedKnowledge = true; row.uncertain = false;
      row.notes = ['已由人工确认为知识错误'];
    } else {
      row.status = 'ocr_error'; row.knowledgeError = false; row.confirmedKnowledge = false;
      row.notes = ['已由人工标记为 OCR 误识别，不计入成绩，也不同步错题'];
    }
    recomputeReport(r); toast('已更新这道题的判定', 'ok'); renderRoute();
  }));
  $('#ocr-print')?.addEventListener('click', () => window.print());
  $('#ocr-regrade')?.addEventListener('click', () => { OCRV.stage = 'confirm'; renderRoute(); });
  $('#ocr-archive')?.addEventListener('click', archiveHomework);
  $('#ocr-archive-2')?.addEventListener('click', archiveHomework);
}

async function archiveHomework() {
  const r = OCRV.report; const a = currentAssignment();
  if (!r) return;
  const existing = OCRV.homeworkId ? STATE.homework.find(x => x.id === OCRV.homeworkId) : null;
  const hw = existing || {
    id: uid('hw'), createdAt: Date.now(), synced: false
  };
  // 重新批改时，内容未变的行不重复累加错误次数
  const prevSync = hw.syncMap || {};
  r.rows.forEach(row => {
    const sig = `${row.status}|${row.recognized}`;
    if (prevSync[row.no] === sig) row.syncDone = true;
  });
  Object.assign(hw, {
    assignmentId: a ? a.id : '', taskId: r.taskId || (a ? a.taskId : ''), title: r.title || (a ? a.title : '手写作业'),
    pages: OCRV.pages.map(p => ({ name: p.name || '页面', dataUrl: p.dataUrl })),
    ocrRaw: OCRV.raw, items: OCRV.items, report: r, accuracy: r.rate,
    confirmedAt: Date.now(), provider: OCRV.provider
  });
  if (!hw.synced) await logSession({ kind: 'ocr-grade', count: r.correct + r.wrong, correct: r.correct, ref: r.taskId });
  const syncedCount = await syncHomeworkMistakes(r);
  const syncMap = {};
  r.rows.forEach(row => { if (row.syncDone) syncMap[row.no] = `${row.status}|${row.recognized}`; });
  hw.syncMap = syncMap;
  hw.synced = true;
  const i = STATE.homework.findIndex(x => x.id === hw.id);
  if (i >= 0) STATE.homework[i] = hw; else STATE.homework.unshift(hw);
  await DB.put('homework', hw);
  OCRV.homeworkId = hw.id;
  toast(syncedCount ? `已归档，${syncedCount} 个知识错误同步到错题本` : '已归档', 'ok', 3500);
  renderRoute();
}

/* ---------------- 历史作业 ---------------- */
VIEWS.history = {
  title: '历史作业',
  render(params) {
    if (params && params.id) return renderHomeworkDetail(params.id);
    const list = STATE.homework.slice().sort((a, b) => b.createdAt - a.createdAt);
    const trend = list.slice(0, 8).reverse().map(h => ({ label: fmtDate(h.createdAt).slice(5), value: Math.round((h.report?.rate || 0) * 100) }));
    const delta = trend.length >= 2 ? trend[trend.length - 1].value - trend[0].value : 0;
    return `
    ${pageHead('历史作业', `已归档 ${list.length} 份手写作业。原始图片、识别文本、批改报告都可回看。`, `<button class="btn primary" data-nav="#/ocr">${icon('camera')} 批改新作业</button>`)}
    ${list.length >= 2 ? `<div class="card chart-card" style="margin-bottom:16px">
      <div class="row"><h3 style="flex:1">正确率变化</h3><span class="badge ${delta >= 0 ? 'ok' : 'bad'}">${delta >= 0 ? '+' : ''}${delta} 个百分点</span></div>
      <div class="small muted" style="margin:2px 0 4px">最近 ${trend.length} 份作业，按完成时间排序。</div>
      ${lineChart(trend, { height: 150 })}
    </div>` : ''}
    ${list.length ? `<div class="grid g3">
      ${list.map(h => `<article class="card card-hover">
        <div style="height:150px;background:var(--surface-3);overflow:hidden;border-radius:14px 14px 0 0;position:relative">
          ${h.pages?.[0]?.dataUrl ? `<img src="${safeImg(h.pages[0].dataUrl)}" alt="" style="width:100%;height:100%;object-fit:cover">` : `<div class="empty" style="padding:40px">${icon('file')}</div>`}
          <span class="badge ${h.report?.rate >= .8 ? 'ok' : h.report?.rate >= .6 ? 'warn' : 'bad'}" style="position:absolute;top:9px;right:9px">${h.report ? pct(h.report.rate) : '—'}</span>
        </div>
        <div class="card-b">
          <div class="row"><b style="flex:1">${esc(h.title || '手写作业')}</b></div>
          <div class="tiny muted mono" style="margin-top:2px">${esc(h.taskId || h.id)}</div>
          <div class="row" style="margin-top:9px;justify-content:space-between"><span class="tiny muted">${fmtDate(h.createdAt, true)}</span><span class="tiny">${h.report?.correct || 0} / ${h.report?.total || 0} 正确</span></div>
          <div class="row" style="margin-top:10px;padding-top:9px;border-top:1px solid var(--border)">
            <a class="small" href="#/homework/${h.id}" style="flex:1">查看报告 ${icon('arrowRight')}</a>
            <button class="btn sm ghost" data-hw-del="${h.id}" title="删除">${icon('trash')}</button>
          </div>
        </div>
      </article>`).join('')}
    </div>` : emptyState('还没有归档作业', '完成一次“听写 → 拍照 → 确认 → 批改”后，报告会保存在这里。', `<button class="btn" data-nav="#/ocr">去批改第一份</button>`)}`;
  },
  mount(params) {
    if (params && params.id) return mountHomeworkDetail(params.id);
    $$('[data-hw-del]').forEach(b => b.addEventListener('click', async () => {
      const h = STATE.homework.find(x => x.id === b.dataset.hwDel);
      if (!h) return;
      if (!await confirmDialog(`删除“${h.title}”及其图片和报告？此操作不可恢复。`, { danger: true, okText: '删除' })) return;
      STATE.homework = STATE.homework.filter(x => x.id !== h.id);
      await DB.del('homework', h.id);
      toast('已删除', 'ok'); renderRoute();
    }));
  }
};

function renderHomeworkDetail(id) {
  const h = STATE.homework.find(x => x.id === id);
  if (!h) return pageHead('作业不存在') + emptyState('找不到这份作业', '可能已被删除。', `<button class="btn" data-nav="#/history">返回历史</button>`);
  const r = h.report || { rows: [], correct: 0, total: 0, rate: 0, uncertain: 0, skipped: 0, wrong: 0 };
  return `
  <div class="row" style="margin-bottom:12px"><a href="#/history" class="small row back-link">${icon('chevronLeft')} 返回历史作业</a></div>
  ${pageHead(h.title || '手写作业', `${esc(h.taskId || '')} · ${fmtDate(h.createdAt, true)} · ${esc(h.provider || '')}`, `
    <button class="btn" id="hw-export">${icon('download')} 导出报告</button>
    <button class="btn" id="hw-print">${icon('printer')} 打印</button>
    <button class="btn primary" id="hw-regrade">${icon('refresh')} 重新批改</button>`)}
  <div class="grid g4" style="margin-bottom:16px">
    ${statCard('正确率', pct(r.rate), `${r.correct} 正确 / ${r.wrong || 0} 错误`, { icon: 'target' })}
    ${statCard('总题数', r.total, `未识别 ${r.skipped || 0}`, { icon: 'file' })}
    ${statCard('待核对', r.uncertain || 0, '黄色标记项', { icon: 'alert' })}
    ${statCard('归档时间', fmtDate(h.confirmedAt || h.createdAt), `${h.pages?.length || 0} 页图片`, { icon: 'clock' })}
  </div>
  <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);align-items:start;margin-bottom:16px">
    <div class="card"><div class="card-h"><h3>原始作业</h3></div><div class="card-b">
      <div class="thumbs">${(h.pages || []).map((p, i) => `<div class="thumb" style="width:100%;height:auto;max-height:300px"><img src="${safeImg(p.dataUrl)}" data-hw-img="${i}" style="object-fit:contain;cursor:zoom-in" alt="第 ${i + 1} 页"></div>`).join('') || '<div class="small muted">未保存图片</div>'}</div>
    </div></div>
    <div class="card"><div class="card-h"><h3>逐题结果</h3><span class="small muted">${r.rows.length} 题</span></div><div class="card-b" style="display:flex;flex-direction:column;gap:6px">
      ${r.rows.map(row => { const [cls, mark, label] = statusMeta(row.status); return `<div class="result-row ${cls}"><div class="result-mark">${mark}</div><div style="flex:1;min-width:0">
        <div class="small"><b>第 ${row.no} 题</b> · ${label} ${row.bookTitle ? '· ' + esc(row.lessonTitle || row.bookTitle) : ''} ${row.ocrIssue ? '· OCR 低置信度' : ''}</div>
        <div class="tiny muted">标准：${esc(row.expected)}　识别：${esc(row.recognized || '—')}</div>
      </div></div>`; }).join('') || '<div class="small muted">无逐题数据</div>'}
    </div></div>
  </div>
  <div class="card pad no-print"><div class="row wrap" style="gap:8px"><span class="small muted">重新批改会载入原始图片和识别文本，你可以在确认页修正后再生成报告。</span><span class="spacer"></span><button class="btn danger" id="hw-delete">${icon('trash')} 删除这份作业</button></div></div>`;
}

function mountHomeworkDetail(id) {
  const h = STATE.homework.find(x => x.id === id); if (!h) return;
  $('#hw-print')?.addEventListener('click', () => window.print());
  $('#hw-export')?.addEventListener('click', () => exportHomeworkReport(h));
  $('#hw-regrade')?.addEventListener('click', () => {
    OCRV = {
      stage: 'confirm', assignmentId: h.assignmentId || '', customKey: '', pages: (h.pages || []).map(p => ({ ...p })), active: 0,
      provider: h.provider || 'gemini', items: (h.items || []).map(x => ({ ...x, confirmed: true })), raw: h.ocrRaw || '',
      error: '', busy: false, progress: '', report: null, homeworkId: h.id, manualText: '', bridgeText: '', testMsg: ''
    };
    if (!currentAssignment()) {
      toast('原任务已删除，只能重新识别或手动填写答案表', 'warn', 4000);
      OCRV.stage = 'setup';
    }
    location.hash = '#/ocr';
  });
  $('#hw-delete')?.addEventListener('click', async () => {
    if (!await confirmDialog('删除这份作业及全部图片？不可恢复。', { danger: true, okText: '删除' })) return;
    STATE.homework = STATE.homework.filter(x => x.id !== h.id); await DB.del('homework', h.id);
    toast('已删除', 'ok'); location.hash = '#/history';
  });
  $$('[data-hw-img]').forEach(img => img.addEventListener('click', () => viewImageFull(h.pages[+img.dataset.hwImg]?.dataUrl)));
}

function viewImageFull(src) {
  openModal({ title: '原始作业图片', wide: true, body: `<div class="img-viewer"><img src="${safeImg(src)}" style="max-height:76vh"></div>` });
}

function exportHomeworkReport(h) {
  const r = h.report || { rows: [] };
  const rows = r.rows.map(row => {
    const [, , label] = statusMeta(row.status);
    return `<tr><td>${row.no}</td><td>${esc(row.prompt || '')}</td><td>${esc(row.expected)}</td><td>${esc(row.recognized || '')}</td><td>${label}</td><td>${esc((row.notes || []).join('；'))}</td></tr>`;
  }).join('');
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(h.title)} 批改报告</title>
  <style>body{font-family:-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;max-width:900px;margin:30px auto;padding:0 20px;color:#172033}h1{font-size:22px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #ddd;padding:7px 8px;text-align:left;vertical-align:top}th{background:#f4f6fa}.meta{color:#666;font-size:12px;margin-bottom:16px}.sum{display:flex;gap:24px;margin:14px 0}.sum b{font-size:20px}</style></head><body>
  <h1>${esc(h.title)} · 批改报告</h1>
  <div class="meta">任务 ID：${esc(h.taskId || '')} · 完成：${fmtDate(h.createdAt, true)} · 正确率：${pct(r.rate || 0)}</div>
  <div class="sum"><div>总题数<br><b>${r.total || 0}</b></div><div>正确<br><b>${r.correct || 0}</b></div><div>错误<br><b>${r.wrong || 0}</b></div><div>待核对<br><b>${r.uncertain || 0}</b></div></div>
  <table><thead><tr><th>题号</th><th>题目</th><th>标准答案</th><th>识别/确认</th><th>判定</th><th>说明</th></tr></thead><tbody>${rows}</tbody></table>
  <p style="margin-top:20px;color:#666;font-size:12px">由 English Vocabulary Lab 导出。OCR 识别结果经人工确认后批改，OCR 误识别不计入知识错误。</p>
  </body></html>`;
  downloadFile(`${h.taskId || 'homework'}-report.html`, html, 'text/html;charset=utf-8');
}
