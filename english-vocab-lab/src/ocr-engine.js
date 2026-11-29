/* ============================================================
   OCR 引擎：图像处理、PDF、Gemini / PaddleOCR / OCR.space、结果解析
   ============================================================ */

const KeyStore = {
  get(provider) { try { return sessionStorage.getItem('evlab.key.' + provider) || ''; } catch (e) { return ''; } },
  set(provider, key) { try { sessionStorage.setItem('evlab.key.' + provider, key); } catch (e) { } },
  clear(provider) { try { sessionStorage.removeItem('evlab.key.' + provider); } catch (e) { } }
};

const OcrCalls = {
  key(provider) { return 'evlab.calls.' + todayKey(); },
  get(provider) {
    try { const all = JSON.parse(localStorage.getItem(this.key()) || '{}'); return all[provider] || 0; } catch (e) { return 0; }
  },
  inc(provider) {
    try {
      const all = JSON.parse(localStorage.getItem(this.key()) || '{}');
      all[provider] = (all[provider] || 0) + 1;
      localStorage.setItem(this.key(), JSON.stringify(all));
    } catch (e) { }
  }
};

function dataUrlToBlob(dataUrl) {
  const [head, b64] = dataUrl.split(',');
  const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
  const bin = atob(b64); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('图片加载失败'));
    img.src = src;
  });
}

const IMG = {
  async rotate(dataUrl, deg = 90) {
    const img = await loadImage(dataUrl);
    const rad = deg * Math.PI / 180;
    const w = Math.abs(img.width * Math.cos(rad)) + Math.abs(img.height * Math.sin(rad));
    const h = Math.abs(img.width * Math.sin(rad)) + Math.abs(img.height * Math.cos(rad));
    const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h);
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2); ctx.rotate(rad);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);
    return c.toDataURL('image/jpeg', 0.92);
  },
  async adjust(dataUrl, brightness = 1, contrast = 1) {
    const img = await loadImage(dataUrl);
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.filter = `brightness(${brightness}) contrast(${contrast})`;
    ctx.drawImage(img, 0, 0);
    return c.toDataURL('image/jpeg', 0.92);
  },
  async downscale(dataUrl, max = 1600) {
    const img = await loadImage(dataUrl);
    if (Math.max(img.width, img.height) <= max) return dataUrl;
    const scale = max / Math.max(img.width, img.height);
    const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.9);
  },
  async applyFilterPreview(imgEl, brightness, contrast, rotateDeg) {
    imgEl.style.filter = `brightness(${brightness}) contrast(${contrast})`;
    imgEl.style.transform = `rotate(${rotateDeg}deg)`;
  },
  async thumbnail(dataUrl, maxWidth = 260) {
    const img = await loadImage(dataUrl);
    const w = Math.min(maxWidth, img.width);
    const h = Math.round(img.height * (w / img.width));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    const out = c.toDataURL('image/jpeg', 0.7);
    c.width = 0; c.height = 0;
    return out;
  },
  async autoEdge(dataUrl) {
    const img = await loadImage(dataUrl);
    const max = 900; const scale = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const brightAt = (x, y) => { const i = (y * w + x) * 4; return (d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114) > 165; };
    let top = -1, bottom = -1, left = -1, right = -1;
    for (let y = 0; y < h; y++) {
      let n = 0; for (let x = 0; x < w; x += 2) if (brightAt(x, y)) n++;
      if (n / (w / 2) > 0.55) { if (top < 0) top = y; bottom = y; }
    }
    for (let x = 0; x < w; x++) {
      let n = 0; for (let y = 0; y < h; y += 2) if (brightAt(x, y)) n++;
      if (n / (h / 2) > 0.55) { if (left < 0) left = x; right = x; }
    }
    if (top < 0 || left < 0) return null;
    const pad = 0.01;
    return [
      { x: clamp(left / w - pad, 0, 1), y: clamp(top / h - pad, 0, 1) },
      { x: clamp(right / w + pad, 0, 1), y: clamp(top / h - pad, 0, 1) },
      { x: clamp(right / w + pad, 0, 1), y: clamp(bottom / h + pad, 0, 1) },
      { x: clamp(left / w - pad, 0, 1), y: clamp(bottom / h + pad, 0, 1) }
    ];
  },
  async perspective(dataUrl, cornersNorm) {
    const img = await loadImage(dataUrl);
    const W = img.width, H = img.height;
    const src = cornersNorm.map(p => ({ x: p.x * W, y: p.y * H }));
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    let outW = Math.round(Math.max(dist(src[0], src[1]), dist(src[3], src[2])));
    let outH = Math.round(Math.max(dist(src[0], src[3]), dist(src[1], src[2])));
    const maxOut = 1800;
    const sc = Math.min(1, maxOut / Math.max(outW, outH));
    outW = Math.max(40, Math.round(outW * sc)); outH = Math.max(40, Math.round(outH * sc));
    // 解 dest -> src 的单应矩阵
    const A = [], B = [];
    const dest = [{ x: 0, y: 0 }, { x: outW, y: 0 }, { x: outW, y: outH }, { x: 0, y: outH }];
    for (let i = 0; i < 4; i++) {
      const { x, y } = dest[i], { x: u, y: v } = src[i];
      A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]); B.push(u);
      A.push([0, 0, 0, x, y, 1, -x * v, -y * v]); B.push(v);
    }
    const M = solveLinear(A, B);
    if (!M) throw new Error('无法计算透视变换，请重新选择四个角');
    const c = document.createElement('canvas'); c.width = outW; c.height = outH;
    const ctx = c.getContext('2d');
    const out = ctx.createImageData(outW, outH);
    const srcCanvas = document.createElement('canvas'); srcCanvas.width = W; srcCanvas.height = H;
    const sctx = srcCanvas.getContext('2d'); sctx.drawImage(img, 0, 0);
    const sd = sctx.getImageData(0, 0, W, H).data;
    for (let y = 0; y < outH; y++) for (let x = 0; x < outW; x++) {
      const den = M[6] * x + M[7] * y + 1;
      const u = (M[0] * x + M[1] * y + M[2]) / den;
      const v = (M[3] * x + M[4] * y + M[5]) / den;
      const oi = (y * outW + x) * 4;
      if (u < 0 || v < 0 || u >= W - 1 || v >= H - 1) { out.data[oi] = out.data[oi + 1] = out.data[oi + 2] = 255; out.data[oi + 3] = 255; continue; }
      const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
      for (let ch = 0; ch < 3; ch++) {
        const p00 = sd[(y0 * W + x0) * 4 + ch], p10 = sd[(y0 * W + x0 + 1) * 4 + ch];
        const p01 = sd[((y0 + 1) * W + x0) * 4 + ch], p11 = sd[((y0 + 1) * W + x0 + 1) * 4 + ch];
        out.data[oi + ch] = (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy;
      }
      out.data[oi + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
    return c.toDataURL('image/jpeg', 0.92);
  }
};

function solveLinear(A, B) {
  const n = B.length;
  const M = A.map((row, i) => [...row, B[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-9) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) if (r !== col) {
      const f = M[r][col] / M[col][col];
      for (let k = col; k <= n; k++) M[r][k] -= f * M[col][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/* ---------------- PDF ---------------- */
async function loadPdfPages(file) {
  const SOURCES = [
    ['https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/', 'pdf.min.js', 'pdf.worker.min.js'],
    ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/', 'pdf.min.js', 'pdf.worker.min.js'],
    ['https://unpkg.com/pdfjs-dist@3.11.174/build/', 'pdf.min.js', 'pdf.worker.min.js']
  ];
  if (!window.pdfjsLib) {
    let lastErr = null;
    for (const [base, lib, worker] of SOURCES) {
      try {
        await new Promise((res, rej) => {
          const s = document.createElement('script');
          const timer = setTimeout(() => rej(new Error('加载超时')), 12000);
          s.src = base + lib;
          s.onload = () => { clearTimeout(timer); res(); };
          s.onerror = () => { clearTimeout(timer); rej(new Error('脚本加载失败')); };
          document.head.appendChild(s);
        });
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + worker;
          break;
        }
      } catch (e) { lastErr = e; }
    }
    if (!window.pdfjsLib) throw new Error('PDF 解析库加载失败（已尝试 3 个 CDN）。请联网后重试，或把 PDF 页面截图成图片上传。' + (lastErr ? ' ' + lastErr.message : ''));
  }
  ensurePdfWorker();
  const buf = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 10); i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1.8 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    pages.push({ name: `${file.name} · 第 ${i} 页`, dataUrl: canvas.toDataURL('image/jpeg', 0.9) });
  }
  if (pdf.numPages > 10) toast('PDF 页数较多，仅载入前 10 页，可分批上传。', 'warn', 4000);
  return pages;
}

/* ---------------- 结果解析 ---------------- */
function stripFences(text) {
  return String(text || '').replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
}

function normalizeOcrItems(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    const s = stripFences(raw);
    try { obj = JSON.parse(s); }
    catch (e) {
      const a = s.indexOf('{'), b = s.lastIndexOf('}');
      if (a >= 0 && b > a) {
        try { obj = JSON.parse(s.slice(a, b + 1)); }
        catch (e2) { return parseNumberedText(s, { confidence: 0.6, needsReview: true }); }
      } else return parseNumberedText(s, { confidence: 0.6, needsReview: true });
    }
  }
  if (!obj) return [];
  let pages = [];
  if (Array.isArray(obj)) {
    if (obj.length && obj[0] && obj[0].items) pages = obj;
    else pages = [{ pageNumber: 1, items: obj }];
  } else if (Array.isArray(obj.pages)) pages = obj.pages;
  else if (Array.isArray(obj.items)) pages = [{ pageNumber: 1, items: obj.items }];
  else if (Array.isArray(obj.results)) pages = [{ pageNumber: 1, items: obj.results }];
  else return [];
  const items = [];
  pages.forEach((pg, pi) => {
    const arr = pg.items || pg.results || [];
    arr.forEach((it) => {
      if (!it) return;
      let text = it.recognizedText != null ? it.recognizedText : (it.text != null ? it.text : it.answer);
      if (text == null) return;
      let conf = it.confidence != null ? Number(it.confidence) : (it.score != null ? Number(it.score) : 0.8);
      if (conf > 1) conf = conf / 100;
      const qno = it.questionNumber != null ? Number(it.questionNumber) : (it.no != null ? Number(it.no) : (it.number != null ? Number(it.number) : null));
      items.push({
        qno: Number.isFinite(qno) && qno > 0 ? qno : null,
        text: String(text),
        confidence: clamp(conf || 0, 0, 1),
        uncertainCharacters: it.uncertainCharacters || it.uncertain || [],
        alternatives: it.alternatives || [],
        needsReview: !!it.needsReview || (conf < 0.75),
        page: pg.pageNumber || pi + 1,
        source: 'ocr'
      });
    });
  });
  return items;
}

function parseNumberedText(text, { confidence = 1, needsReview = false } = {}) {
  const lines = String(text || '').split(/\r?\n/);
  const items = [];
  lines.forEach(line => {
    let s = line.trim();
    if (!s) return;
    if (/^[-=_*·•]{3,}$/.test(s)) return;
    let qno = null;
    const m = s.match(/^(?:Q|q|第)?\s*(\d{1,3})\s*(?:题)?\s*[.、)．:：\-–—]\s*(.*)$/);
    if (m) { qno = +m[1]; s = m[2].trim(); }
    else {
      const m2 = s.match(/^(?:Q|q)\s*(\d{1,3})\s+(.*)$/);
      if (m2) { qno = +m2[1]; s = m2[2].trim(); }
      else s = s.replace(/^[-•·*]\s*/, '');
    }
    if (!s) return;
    items.push({
      qno, text: s, confidence,
      uncertainCharacters: [], alternatives: [], needsReview,
      source: 'text', page: 1
    });
  });
  return items;
}

function assignSequentialQnos(items) {
  let n = 1;
  return items.map(it => ({ ...it, qno: it.qno || n++ }));
}

/* ---------------- 提供商 ---------------- */
const OcrProviders = {
  async testGemini(opts = {}) {
    const key = KeyStore.get('gemini');
    if (!key) throw new Error('请先填写 Gemini API Key');
    const model = String(opts.model || SETTINGS.geminiModel || '').trim();
    if (!model) throw new Error('未填写模型名称');
    const base = (SETTINGS.geminiEndpoint || '').replace(/\/+$/, '');
    let count = 0, hasModel = false, listError = '';
    try {
      const res = await fetch(`${base}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
      const text = await res.text();
      if (res.ok) {
        const data = JSON.parse(text);
        const models = (data.models || []).map(m => (m.name || '').replace('models/', ''));
        count = models.length;
        hasModel = models.includes(model);
      } else listError = handleApiError(res.status, text, 'Gemini');
    } catch (e) { listError = e.message; }
    /* 真实图片探测：只有它成功才算「能用于 OCR」。
     * 2.5-flash 仍在列表里但对新账号 404，所以不能只凭列表判断。 */
    const probe = await geminiProbeModel(model, { image: opts.image !== false });
    return {
      ok: !!probe.ok, count, hasModel, model, listError,
      http: probe.http, elapsedMs: probe.elapsedMs, text: probe.text || '',
      error: probe.error || '', detail: probe.detail || '', suggestion: probe.suggestion || '',
      probe: probe.ok ? '真实图片 generateContent 调用成功' : '真实图片调用失败'
    };
  },

  async testPaddle() {
    const url = SETTINGS.paddleUrl;
    if (!url) throw new Error('请填写本地 OCR 服务地址');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res = await fetch(url, { method: 'GET', signal: ctrl.signal });
      clearTimeout(timer);
      if (res.status === 405 || res.status === 400 || res.status === 422) {
        return { ok: true, status: res.status, note: '服务可达；该地址只接受 POST 识别请求。' };
      }
      if (!res.ok) throw new Error(`本地服务返回 HTTP ${res.status}`);
      return { ok: true, status: res.status };
    } catch (e) {
      clearTimeout(timer);
      if (e.name === 'AbortError') throw new Error('连接超时。请确认本地服务已启动，并允许跨域访问（CORS）。');
      throw new Error('无法连接本地 OCR 服务。需要先在本机安装并启动 PaddleOCR 服务，详见使用说明。');
    }
  },

  async testSpace() {
    const key = KeyStore.get('ocrspace');
    if (!key) throw new Error('请先填写 OCR.space API Key');
    const c = document.createElement('canvas'); c.width = 160; c.height = 60;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 160, 60);
    ctx.fillStyle = '#111'; ctx.font = 'bold 30px Arial'; ctx.fillText('TEST 123', 12, 40);
    const fd = new FormData();
    fd.append('apikey', key); fd.append('language', 'eng'); fd.append('OCREngine', '2');
    fd.append('base64Image', c.toDataURL('image/png'));
    let res;
    try { res = await fetch(SETTINGS.ocrSpaceEndpoint || 'https://api.ocr.space/parse/image', { method: 'POST', body: fd }); }
    catch (e) { throw new Error('无法连接 OCR.space，请检查网络。'); }
    const data = await res.json().catch(() => null);
    if (!data) throw new Error('OCR.space 返回内容无法解析');
    if (data.IsErroredOnProcessing) throw new Error('密钥或请求未被接受：' + (Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : data.ErrorMessage || '未知错误'));
    const text = (data.ParsedResults || []).map(r => r.ParsedText || '').join(' ').trim();
    return { ok: true, text };
  },

  async recognizeGemini(pages, prompt, onProgress) {    const key = KeyStore.get('gemini');
    if (!key) throw new Error('缺少 Gemini API Key。请在识别设置中填写，或改用本地/手动方式。');
    if (!SETTINGS.allowCloudUpload) throw new Error('当前设置为“仅本地识别”，已阻止云端上传。可在设置中允许上传，或改用 PaddleOCR。');
    const base = (SETTINGS.geminiEndpoint || '').replace(/\/+$/, '');
    const model = SETTINGS.geminiModel;
    const parts = [{ text: prompt }];
    for (let i = 0; i < pages.length; i++) {
      onProgress && onProgress(`正在上传第 ${i + 1} / ${pages.length} 页…`);
      const compressed = await IMG.downscale(pages[i].dataUrl, 1600);
      parts.push({ inline_data: { mime_type: 'image/jpeg', data: compressed.split(',')[1] } });
    }
    onProgress && onProgress('等待视觉模型返回识别结果…');
    const res = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json', maxOutputTokens: 8192 }
      })
    });
    OcrCalls.inc('gemini');
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(handleApiError(res.status, t, 'Gemini'));
    }
    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    if (!text) throw new Error('模型没有返回文本。可能被安全策略拦截，请换一张更清晰的图片重试。');
    const items = normalizeOcrItems(text);
    if (!items.length) throw new Error('返回内容无法解析为题目列表。请点击“查看原始返回”检查，或改用手动录入。');
    return { items, raw: text, provider: 'gemini', model };
  },

  async recognizePaddle(pages, prompt, onProgress) {
    const url = SETTINGS.paddleUrl;
    if (!url) throw new Error('请先在设置中填写本地 PaddleOCR 服务地址。');
    const all = []; const raws = [];
    for (let i = 0; i < pages.length; i++) {
      onProgress && onProgress(`正在调用本地 OCR（第 ${i + 1} / ${pages.length} 页）…`);
      const blob = dataUrlToBlob(await IMG.downscale(pages[i].dataUrl, 1800));
      const fd = new FormData();
      fd.append('file', blob, `page-${i + 1}.jpg`);
      let res;
      try { res = await fetch(url, { method: 'POST', body: fd }); }
      catch (e) { throw new Error('无法连接本地 OCR 服务。请确认服务已启动，并已允许来自本页面的跨域请求（CORS）。图片没有被上传到第三方。'); }
      if (!res.ok) { const t = await res.text().catch(() => ''); throw new Error(`本地 OCR 返回 HTTP ${res.status}${t ? '：' + t.slice(0, 160) : ''}`); }
      const data = await res.json();
      raws.push(data);
      const items = normalizePaddle(data, i + 1);
      all.push(...items);
    }
    if (!all.length) throw new Error('本地服务返回了空结果。请确认服务输入字段为 file，并返回 text/score 或 items。');
    return { items: all, raw: JSON.stringify(raws, null, 2), provider: 'paddle' };
  },

  async recognizeSpace(pages, prompt, onProgress) {
    const key = KeyStore.get('ocrspace');
    if (!key) throw new Error('缺少 OCR.space API Key。免费 Key 可在 ocr.space 申请，或改用其他方式。');
    if (!SETTINGS.allowCloudUpload) throw new Error('当前设置为“仅本地识别”，已阻止上传到 OCR.space。');
    const all = []; const raws = [];
    for (let i = 0; i < pages.length; i++) {
      onProgress && onProgress(`正在调用 OCR.space（第 ${i + 1} / ${pages.length} 页）…`);
      const fd = new FormData();
      fd.append('apikey', key);
      fd.append('language', 'eng');
      fd.append('isOverlayRequired', 'true');
      fd.append('OCREngine', '2');
      fd.append('scale', 'true');
      const small = await IMG.downscale(pages[i].dataUrl, 1500);
      fd.append('base64Image', small);
      let res;
      try { res = await fetch(SETTINGS.ocrSpaceEndpoint || 'https://api.ocr.space/parse/image', { method: 'POST', body: fd }); }
      catch (e) { throw new Error('无法连接 OCR.space，请检查网络或广告拦截插件。'); }
      OcrCalls.inc('ocrspace');
      const data = await res.json().catch(() => null);
      raws.push(data);
      if (!data) throw new Error('OCR.space 返回了无法解析的内容。');
      if (data.IsErroredOnProcessing) throw new Error('OCR.space 识别失败：' + (Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join('; ') : data.ErrorMessage || '未知错误'));
      const parsed = (data.ParsedResults || []).map(r => r.ParsedText || '').join('\n');
      if (!parsed.trim()) throw new Error('OCR.space 没有识别到文字。图片可能太模糊，或手写体不被该引擎支持。');
      const items = parseNumberedText(parsed, { confidence: 0.65, needsReview: true });
      items.forEach(it => it.page = i + 1);
      all.push(...items);
    }
    return { items: all, raw: JSON.stringify(raws, null, 2), provider: 'ocrspace', warning: 'OCR.space 主要面向印刷文字，手写识别精度有限；所有结果都标记为需人工确认。' };
  }
};

function normalizePaddle(data, page) {
  if (!data) return [];
  if (Array.isArray(data.items)) return normalizeOcrItems({ pages: [{ pageNumber: page, items: data.items }] });
  if (Array.isArray(data.pages)) return normalizeOcrItems(data);
  const out = [];
  const pushText = (txt, score) => {
    if (txt == null) return;
    const parsed = parseNumberedText(String(txt).replace(/\s*\n\s*/g, '\n'), { confidence: score == null ? 0.8 : score, needsReview: (score || 0.8) < 0.75 });
    parsed.forEach(p => out.push({ ...p, page }));
  };
  const arr = data.result || data.results || data.data;
  // PaddleOCR 常见返回：result = [[box, [text, score]], ...]；也兼容 {rec_texts, rec_scores} 与纯文本数组
  const isDetection = (n) => Array.isArray(n) && n.length === 2 && Array.isArray(n[1]) && typeof n[1][0] === 'string';
  const walk = (node) => {
    if (node == null) return;
    if (typeof node === 'string') { pushText(node); return; }
    if (Array.isArray(node)) {
      if (isDetection(node)) {
        const conf = Number(node[1][1]);
        pushText(node[1][0], Number.isFinite(conf) ? (conf > 1 ? conf / 100 : conf) : undefined);
        return;
      }
      node.forEach(walk);
      return;
    }
    if (typeof node !== 'object') return;
    if (Array.isArray(node.rec_texts)) {
      node.rec_texts.forEach((t, i) => pushText(t, node.rec_scores && node.rec_scores[i]));
      return;
    }
    if (typeof node.text === 'string') { pushText(node.text, node.score != null ? node.score : node.confidence); return; }
    if (typeof node.rec_text === 'string') { pushText(node.rec_text, node.rec_score); return; }
    ['result', 'results', 'data', 'lines', 'items'].forEach(k => { if (node[k]) walk(node[k]); });
  };
  walk(arr);
  if (!out.length && data.text) pushText(data.text, data.score);
  return out.length ? assignSequentialQnos(out) : normalizeOcrItems(data);
}

/* ---------------- Gemini 真实模型列表 / 真实图片探测 ----------------
 * 列表里存在 ≠ 账号可调用：gemini-2.5-flash 仍在 /models 返回中，
 * 但新账号调用会 404 并提示改用新模型。所以这里分开两件事：
 *   1) list 只说明「接口存在这个模型」
 *   2) probe 用一张真实小图发 generateContent，才说明「这个账号能用它看图」
 */
function geminiSuggestModel(text) {
  const s = String(text || '');
  const hits = [...s.matchAll(/models\/([A-Za-z0-9._-]{3,80})/g)].map(m => m[1]);
  const uniq = [...new Set(hits)].filter(x => x && x !== SETTINGS.geminiModel);
  return uniq[0] || '';
}

async function geminiListModels() {
  const key = KeyStore.get('gemini');
  if (!key) throw new Error('请先填写 Gemini API Key');
  const base = (SETTINGS.geminiEndpoint || '').replace(/\/+$/, '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(`${base}/models?pageSize=200`, { headers: { 'x-goog-api-key': key }, signal: ctrl.signal });
    const text = await res.text();
    clearTimeout(timer);
    if (!res.ok) throw new Error(handleApiError(res.status, text, 'Gemini'));
    let data = null;
    try { data = JSON.parse(text); } catch (e) { throw new Error('模型列表返回的不是 JSON'); }
    const rows = (data.models || [])
      .map(m => ({ id: String(m.name || '').replace('models/', ''), display: m.displayName || '', methods: m.supportedGenerationMethods || [] }))
      .filter(m => m.id && m.methods.includes('generateContent'))
      /* 排除 TTS / Live / 转写 / 嵌入 / 图像生成 / 研究型代理：它们不是词汇页 OCR 候选 */
      .filter(m => !/(tts|live|transcribe|embedding|aqa|lyria|robotics|computer-use|deep-research|antigravity|image)/i.test(m.id))
      .map(m => ({ ...m, vision: /gemini-(2|3|4)|flash|pro/i.test(m.id), verified: false }));
    rows.sort((a, b) => (Number(b.vision) - Number(a.vision)) || a.id.localeCompare(b.id));
    return { models: rows, total: rows.length, at: Date.now(), endpoint: base };
  } catch (e) {
    clearTimeout(timer);
    throw new Error(e.name === 'AbortError' ? '拉取模型列表超时（20 秒）' : e.message);
  }
}

/* 真实图片探测：96×96 白底黑字 A，要求模型只回一个字母。
 * 只有 HTTP 200 且拿到非空文本才算可用；404/400 时把上游原文与建议模型一起带回。 */
async function geminiProbeModel(model, opts = {}) {
  const key = KeyStore.get('gemini');
  if (!key) throw new Error('请先填写 Gemini API Key');
  const base = (SETTINGS.geminiEndpoint || '').replace(/\/+$/, '');
  const m = String(model || '').trim();
  if (!m) throw new Error('未填写模型名称');
  let parts;
  if (opts.image === false) {
    parts = [{ text: 'Reply with the single word: OK' }];
  } else {
    const c = document.createElement('canvas'); c.width = 96; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 96, 96);
    ctx.fillStyle = '#111'; ctx.font = 'bold 64px serif'; ctx.fillText('A', 26, 74);
    parts = [
      { text: 'Read the single capital letter in this image. Reply with that letter only.' },
      { inline_data: { mime_type: 'image/png', data: c.toDataURL('image/png').split(',')[1] } }
    ];
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 40000);
  const t0 = Date.now();
  const call = () => fetch(`${base}/models/${encodeURIComponent(m)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: 16, temperature: 0 } }),
    signal: ctrl.signal
  });
  try {
    let res = null, text = '', attempt = 0;
    /* 429/5xx 是服务端瞬时问题（实测 gemini-3.8-flash 首次返回 503），重试一次再下结论；
       404 不重试——那是模型真的不可用，重试只是浪费额度。 */
    for (attempt = 1; attempt <= 2; attempt++) {
      res = await call();
      text = await res.text();
      if (res.ok || (res.status !== 429 && res.status < 500) || attempt === 2) break;
      await new Promise(r => setTimeout(r, 1500));
    }
    clearTimeout(timer);
    const elapsedMs = Date.now() - t0;
    if (!res.ok) {
      let detail = '';
      try { const j = JSON.parse(text); detail = j.error?.message || ''; } catch (e) { detail = String(text || '').slice(0, 300); }
      return { ok: false, http: res.status, model: m, elapsedMs, attempts: attempt, error: handleApiError(res.status, text, 'Gemini'), detail, suggestion: geminiSuggestModel(detail) };
    }
    let j = null;
    try { j = JSON.parse(text); } catch (e) { return { ok: false, http: res.status, model: m, elapsedMs, attempts: attempt, error: '返回不是 JSON', detail: String(text).slice(0, 200), suggestion: '' }; }
    const out = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
    if (!out) return { ok: false, http: res.status, model: m, elapsedMs, attempts: attempt, error: '模型返回空文本（可能被安全策略拦截）', detail: '', suggestion: '' };
    return { ok: true, http: res.status, model: m, elapsedMs, attempts: attempt, text: out, image: opts.image !== false, suggestion: '' };
  } catch (e) {
    clearTimeout(timer);
    return { ok: false, http: 0, model: m, elapsedMs: Date.now() - t0, error: e.name === 'AbortError' ? '调用超时（40 秒）' : ('网络不可达：' + e.message), detail: '', suggestion: '' };
  }
}

function handleApiError(status, body, provider) {
  let detail = '';
  try { const j = JSON.parse(body); detail = j.error?.message || j.message || ''; } catch (e) { detail = String(body || '').slice(0, 200); }
  if (status === 400) return `${provider} 请求参数有误（400）。${detail || '可能是模型名称不存在，请在设置中修改模型名称。'}`;
  if (status === 401 || status === 403) return `${provider} 鉴权失败（${status}）。请检查 API Key 是否有效、是否有该模型权限。${detail}`;
  if (status === 404) {
    const sug = provider === 'Gemini' ? geminiSuggestModel(detail) : '';
    return `${provider} 找不到该模型或接口（404）。请在设置中把模型名称改成你账号可用的视觉模型。${detail}${sug ? `（可在设置页一键改用 ${sug}）` : ''}`;
  }
  if (status === 429) return `${provider} 免费额度可能已用尽或请求过快（429）。系统不会自动切换到付费服务。请稍后再试，或改用本地 PaddleOCR / 手动录入。${detail}`;
  if (status >= 500) return `${provider} 服务端错误（${status}），请稍后重试。${detail}`;
  return `${provider} 请求失败（${status}）。${detail}`;
}

/* ---------------- 批改 ---------------- */
function gradeHomework(assignment, ocrItems, overrides = {}) {
  const rows = [];
  const map = new Map();
  ocrItems.forEach(it => { if (it.qno != null && !map.has(it.qno)) map.set(it.qno, it); });
  const items = assignment.items || [];
  items.forEach(item => {
    const rec = map.get(item.no);
    const row = {
      no: item.no, prompt: item.prompt, expected: item.answer, type: item.type,
      recognized: rec ? rec.text : '', confidence: rec ? rec.confidence : 0,
      ocrIssue: rec ? (rec.confidence < 0.7 || rec.needsReview) : false,
      hasAnswer: !!rec, confirmed: rec ? rec.confirmed !== false : false,
      page: rec ? rec.page : null, kind: item.kind, refId: item.refId,
      bookId: item.bookId || '', bookTitle: item.bookTitle || '', lessonId: item.lessonId || '',
      lessonTitle: item.lessonTitle || '', entryId: item.entryId || '',
      status: 'skipped', notes: [], errors: [], diff: [], override: overrides[item.no] || null
    };
    if (!rec) { row.status = 'skipped'; row.notes = ['未识别到该题答案']; }
    else if (rec.confirmed === false) { row.status = 'unconfirmed'; row.notes = ['尚未人工确认']; }
    else {
      const text = row.override != null ? row.override : rec.text;
      row.recognized = text;
      const g = GRADING.grade({ type: item.type, answer: item.answer }, text);
      row.status = g.status; row.notes = g.notes; row.errors = g.errors || []; row.given = g.given;
      if (row.ocrIssue && (g.status === 'wrong' || g.status === 'partial')) {
        row.status = 'uncertain';
        row.notes = ['OCR 置信度较低，请判断是识别错误还是知识错误', ...g.notes];
        row.knowledgeError = false;
      } else if (g.status === 'wrong' || g.status === 'partial') {
        row.knowledgeError = true;
      } else row.knowledgeError = false;
    }
    rows.push(row);
  });
  // 识别出来但任务里没有的题号
  const extras = ocrItems.filter(it => it.qno == null || !items.some(x => x.no === it.qno));
  const correct = rows.filter(r => r.status === 'correct' || r.status === 'variant').length;
  const wrong = rows.filter(r => r.status === 'wrong' || r.status === 'partial').length;
  const uncertain = rows.filter(r => r.status === 'uncertain' || r.status === 'unconfirmed').length;
  const skipped = rows.filter(r => r.status === 'skipped').length;
  const graded = rows.length - skipped - uncertain;
  const wordRows = rows.filter(r => r.type === 'word');
  const wordWrong = wordRows.filter(r => r.status === 'wrong' || r.status === 'partial').length;
  return {
    createdAt: Date.now(), assignmentId: assignment.id, taskId: assignment.taskId, title: assignment.title,
    rows, extras, total: rows.length, correct, wrong, uncertain, skipped,
    rate: graded > 0 ? correct / graded : 0,
    spellingErrorRate: wordRows.length ? wordWrong / wordRows.length : 0,
    reviewWords: rows.filter(r => ['wrong', 'partial', 'uncertain'].includes(r.status) && r.type === 'word').map(r => ({
      answer: r.expected, wordId: r.refId, prompt: r.prompt, lessonId: r.lessonId, lessonTitle: r.lessonTitle, bookId: r.bookId
    })),
    reviewPhrases: rows.filter(r => ['wrong', 'partial', 'uncertain'].includes(r.status) && r.kind === 'phrase').map(r => ({ answer: r.expected, refId: r.refId }))
  };
}

async function syncHomeworkMistakes(report) {
  let n = 0;
  for (const row of report.rows) {
    if (row.syncDone) continue;
    const ok = row.status === 'correct' || row.status === 'variant';
    const bad = row.status === 'wrong' || row.status === 'partial';
    if (!ok && !bad) continue;
    if (bad && row.uncertainKnowledge) continue;
    if (bad && row.ocrIssue && !row.confirmedKnowledge) continue;
    await SRS.recordResult({
      type: row.type === 'zh' ? 'word' : row.type === 'sentence' ? 'sentence' : row.kind === 'phrase' ? 'phrase' : 'word',
      refId: row.refId || '',
      prompt: row.prompt || '',
      answer: row.expected
    }, ok, { given: row.recognized, source: 'ocr', bookId: row.bookId, bookTitle: row.bookTitle, lessonId: row.lessonId, lessonTitle: row.lessonTitle, entryId: row.entryId });
    row.syncDone = true;
    if (bad) n++;
  }
  return n;
}

/* ============================================================
   硅基流动（OpenAI 兼容）+ 多引擎基础设施
   ------------------------------------------------------------
   约束：
   - 端点/模型/代理/单价全部来自 SETTINGS，可改可清
   - Key 只在 sessionStorage；代理模式由本机环境变量持有 Key
   - 未配置/被 CORS 拦截必须显示真实原因，不伪装成可用
   ============================================================ */
/* 不再提供“永久默认视觉模型”：模型会下线，必须由真实列表或用户手填决定。 */
const SF_DEFAULT_MODEL = '';

function tbPromptPack() {
  const key = ['vocab', 'handwriting', 'exam'].includes(SETTINGS.promptActive) ? SETTINGS.promptActive : 'vocab';
  const tpl = (SETTINGS.promptTemplates && SETTINGS.promptTemplates[key]) || DEFAULT_SETTINGS.promptTemplates[key];
  /* 版本号 = 模板内容哈希；结果里必须带上，才能证明用的是哪一版提示词 */
  let h = 2166136261;
  const s = key + ':' + tpl;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return { key, text: tpl, version: 'p' + (h >>> 0).toString(16) };
}

function tbHashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16) + '-' + s.length.toString(36);
}

/* ---------------- 每日用量 / 预算 ---------------- */
const OcrUsage = {
  key() { return 'evlab.ocr.usage.' + todayKey(); },
  get() { try { return JSON.parse(localStorage.getItem(this.key()) || '{}'); } catch (e) { return {}; } },
  add(provider, usage) {
    const all = this.get();
    const cur = all[provider] || { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, cost: 0, costKnown: true };
    cur.calls++;
    const u = usage || {};
    cur.promptTokens += +u.prompt_tokens || 0;
    cur.completionTokens += +u.completion_tokens || 0;
    cur.totalTokens += +u.total_tokens || ((+u.prompt_tokens || 0) + (+u.completion_tokens || 0));
    if (provider === 'siliconflow') {
      const pin = +SETTINGS.siliconflowPriceIn || 0, pout = +SETTINGS.siliconflowPriceOut || 0;
      if (pin > 0 || pout > 0) {
        cur.cost += ((+u.prompt_tokens || 0) / 1e6) * pin + ((+u.completion_tokens || 0) / 1e6) * pout;
      } else { cur.costKnown = false; }
    }
    all[provider] = cur;
    try { localStorage.setItem(this.key(), JSON.stringify(all)); } catch (e) { }
    return cur;
  },
  costLabel(provider) {
    const c = this.get()[provider];
    if (!c) return '0 tokens · 无法估算';
    if (provider === 'siliconflow' && (!(+SETTINGS.siliconflowPriceIn) && !(+SETTINGS.siliconflowPriceOut))) return c.totalTokens + ' tokens · 无法估算（未填单价）';
    return c.totalTokens + ' tokens · ' + (c.cost || 0).toFixed(4) + ' 元（按你填的单价）';
  }
};

const OcrBudget = {
  used() { return Object.values(OcrUsage.get()).reduce((n, x) => n + (+x.totalTokens || 0), 0); },
  limit() { return Math.max(0, +SETTINGS.siliconflowBudgetTokens || 0); },
  status() {
    const used = this.used(), limit = this.limit();
    return { used, limit, ok: !limit || used < limit, remaining: limit ? Math.max(0, limit - used) : null };
  }
};

/* ---------------- 缓存：同图 + 同模型 + 同模板 + 同参数不重复请求 ---------------- */
const OcrCache = {
  key(provider, dataUrl, promptVersion, model, params) {
    return tbHashString([provider, model || '', promptVersion || '', JSON.stringify(params || {}), dataUrl || ''].join('|'));
  },
  mem: new Map(),
  load() {
    try { return JSON.parse(localStorage.getItem('evlab.ocr.cache.v1') || '[]'); } catch (e) { return []; }
  },
  save(list) { try { localStorage.setItem('evlab.ocr.cache.v1', JSON.stringify(list.slice(-15))); } catch (e) { } },
  get(k) {
    if (!SETTINGS.ocrCacheEnabled) return null;
    if (this.mem.has(k)) return { hit: true, ...this.mem.get(k) };
    const hit = this.load().find(x => x.k === k);
    if (hit) { this.mem.set(k, hit); return { hit: true, ...hit }; }
    return null;
  },
  put(k, provider, result) {
    if (!SETTINGS.ocrCacheEnabled) return;
    const rec = { k, provider, at: Date.now(), result };
    this.mem.set(k, rec);
    this.save(this.load().concat([rec]));
  },
  clear() { this.mem.clear(); try { localStorage.removeItem('evlab.ocr.cache.v1'); } catch (e) { } },
  count() { return this.load().length; }
};

/* ---------------- 引擎状态：已验证 / 未验证 / 不可用，附原因 ---------------- */
function tbEngineCheck(provider) { try { return JSON.parse(localStorage.getItem('evlab.engine.check.' + provider) || 'null'); } catch (e) { return null; } }
function tbRecordEngineCheck(provider, ok, detail) {
  try { localStorage.setItem('evlab.engine.check.' + provider, JSON.stringify({ ok: !!ok, detail: String(detail || '').slice(0, 300), at: Date.now() })); } catch (e) { }
}
function tbEngineStatus(provider) {
  const cloud = ['gemini', 'siliconflow', 'space'].includes(provider);
  if (SETTINGS.localOnly && cloud) return { status: 'unavailable', label: '不可用', reason: '当前为纯本地模式，云端调用被拒绝' };
  if (provider === 'gemini') {
    if (!KeyStore.get('gemini')) return { status: 'unconfigured', label: '未配置', reason: '未填写 Gemini API Key' };
    const c = tbEngineCheck('gemini');
    return c && c.ok ? { status: 'verified', label: '已验证', reason: c.detail } : { status: 'untested', label: '未验证', reason: '有 Key，但本次会话尚未成功调用' };
  }
  if (provider === 'siliconflow') {
    const hasKey = !!KeyStore.get('siliconflow');
    const hasProxy = !!SETTINGS.siliconflowProxyUrl;
    if (!hasKey && !hasProxy) return { status: 'unconfigured', label: '未配置', reason: '未填写 Key，也未配置本地代理' };
    const c = tbEngineCheck('siliconflow');
    return c && c.ok ? { status: 'verified', label: '已验证', reason: c.detail }
      : { status: 'untested', label: '未验证', reason: hasProxy ? '经本地代理，尚未完成真实调用' : '有 Key，但尚未完成真实调用/CORS 探测' };
  }
  if (provider === 'paddle') {
    if (!SETTINGS.paddleUrl) return { status: 'unconfigured', label: '未配置', reason: '未填写本地服务地址' };
    const c = tbEngineCheck('paddle');
    return c && c.ok ? { status: 'verified', label: '已验证', reason: c.detail } : { status: 'untested', label: '未验证', reason: '地址已填，但本次会话尚未连通' };
  }
  if (provider === 'space') {
    if (!KeyStore.get('ocrspace')) return { status: 'unconfigured', label: '未配置', reason: '未填写 OCR.space Key' };
    const c = tbEngineCheck('ocrspace');
    return c && c.ok ? { status: 'verified', label: '已验证', reason: c.detail } : { status: 'untested', label: '未验证', reason: '有 Key，但尚未成功调用' };
  }
  if (provider === 'bridge') return { status: 'available', label: '可用（人工）', reason: '复制粘贴，不自动联网' };
  if (provider === 'manual') return { status: 'available', label: '可用（人工）', reason: '不调用任何 OCR' };
  return { status: 'unknown', label: '未知', reason: '未知引擎' };
}

/* ---------------- 硅基流动请求 ---------------- */
function sfBase() { return (SETTINGS.siliconflowEndpoint || '').replace(/\/+$/, ''); }
function sfProxy() { return (SETTINGS.siliconflowProxyUrl || '').replace(/\/+$/, ''); }
function sfMode() { return sfProxy() ? 'proxy' : 'direct'; }
function sfEndpoint(path) {
  return sfProxy() ? `${sfProxy()}/v1${path}` : `${sfBase()}${path}`;
}
function sfHeaders() {
  const h = { 'Content-Type': 'application/json' };
  /* 代理模式不把 Key 发到浏览器侧，Key 存在代理进程的环境变量里 */
  if (!sfProxy()) {
    const k = KeyStore.get('siliconflow');
    if (k) h.Authorization = 'Bearer ' + k;
  }
  return h;
}

async function sfFetchJson(path, body, opts = {}) {
  const timeoutMs = opts.timeoutMs || +SETTINGS.siliconflowTimeoutMs || 60000;
  const retries = opts.retries == null ? (+SETTINGS.siliconflowRetries || 0) : opts.retries;
  const total = retries + 1;
  const note = (payload) => { if (typeof opts.onAttempt === 'function') { try { opts.onAttempt(payload); } catch (e) { } } };
  let lastErr = '';
  let attemptNo = 0;
  for (let attempt = 0; attempt <= retries; attempt++) {
    attemptNo = attempt + 1;
    note({ phase: 'request', attempt: attemptNo, total });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const t0 = performance.now();
    try {
      const res = await fetch(sfEndpoint(path), {
        method: 'POST', headers: sfHeaders(),
        body: JSON.stringify(body), signal: ctrl.signal
      });
      const text = await res.text();
      clearTimeout(timer);
      if (res.status === 429 || res.status >= 500) {
        lastErr = handleApiError(res.status, text, '硅基流动');
        if (attempt < retries) {
          note({ phase: 'retry', attempt: attemptNo, total, status: res.status, error: lastErr });
          await new Promise(r => setTimeout(r, 800 * Math.pow(2, attempt))); continue;
        }
        throw new Error(lastErr);
      }
      if (!res.ok) throw new Error(handleApiError(res.status, text, '硅基流动'));
      let json = null;
      try { json = JSON.parse(text); } catch (e) { throw new Error('硅基流动返回的不是 JSON：' + text.slice(0, 160)); }
      return { json, elapsedMs: Math.round(performance.now() - t0), status: res.status, attempts: attemptNo };
    } catch (e) {
      clearTimeout(timer);
      if (e.name === 'AbortError') {
        lastErr = `调用超时（${timeoutMs} ms）`;
        if (attempt < retries) { note({ phase: 'timeout', attempt: attemptNo, total, error: lastErr }); continue; }
      } else if (e.message && !/鉴权|参数|模型|额度/.test(e.message)) {
        lastErr = e.message;
        if (attempt < retries) { await new Promise(r => setTimeout(r, 500 * (attempt + 1))); continue; }
      } else { throw e; }
    }
  }
  const err = new Error(lastErr || '硅基流动请求失败');
  err.code = 'SF_REQUEST_FAILED';
  throw err;
}

async function sfListModels() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(sfEndpoint('/models'), { headers: sfHeaders(), signal: ctrl.signal });
    const text = await res.text();
    clearTimeout(timer);
    if (!res.ok) throw new Error(handleApiError(res.status, text, '硅基流动'));
    const data = JSON.parse(text);
    const models = (data.data || data.models || []).map(m => m.id || m.name).filter(Boolean);
    return { ok: true, models, count: models.length };
  } catch (e) {
    clearTimeout(timer);
    throw new Error(e.name === 'AbortError' ? '拉取模型列表超时（20 秒）' : ('拉取模型列表失败：' + e.message));
  }
}

/* 真实 CORS 探测：只发最小请求，记录可读性，不猜测 */
async function probeSiliconFlowCors() {
  const base = sfBase();
  const key = KeyStore.get('siliconflow');
  const auth = 'Bearer ' + (key || 'evlab-invalid-probe-key');
  const out = { at: Date.now(), base, mode: sfMode(), keySource: key ? 'session-key' : 'invalid-probe-key', get: null, post: null };
  const t0 = performance.now();
  try {
    const r = await fetch(`${base}/models`, { headers: { Authorization: auth } });
    const txt = await r.text();
    out.get = { readable: true, status: r.status, sample: txt.slice(0, 160) };
  } catch (e) {
    out.get = { readable: false, error: e.message };
  }
  try {
    const r = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: auth },
      body: JSON.stringify({ model: SETTINGS.siliconflowModel || 'probe-model', max_tokens: 1, messages: [{ role: 'user', content: 'ping' }] })
    });
    const txt = await r.text();
    out.post = { readable: true, status: r.status, sample: txt.slice(0, 200) };
  } catch (e) {
    out.post = { readable: false, error: e.message };
  }
  out.elapsedMs = Math.round(performance.now() - t0);
  out.verdict = out.post.readable ? 'direct-readable' : (out.get.readable ? 'get-readable-post-blocked' : 'blocked-or-unreachable');
  out.conclusion = out.post.readable
    ? 'file:// 下可直接读取响应（HTTP ' + out.post.status + '）；能否真正识别取决于 Key 与模型权限'
    : 'file:// 下无法读取响应：' + ((out.post && out.post.error) || '未知') + '。请改用本地代理或同协议端点';
  return out;
}

async function recognizeSiliconFlow(pages, prompt, onProgress) {
  if (SETTINGS.localOnly) throw new Error('当前为纯本地模式，已拒绝云端调用');
  if (!KeyStore.get('siliconflow') && !sfProxy()) throw new Error('硅基流动未配置：请填写 API Key，或配置本地代理');
  if (!SETTINGS.allowCloudUpload) throw new Error('当前设置为仅本地处理，已阻止云端上传');
  const model = String(SETTINGS.siliconflowModel || '').trim();
  if (!model) throw new Error('未选择硅基流动视觉模型：请先拉取真实模型列表并选择，或手动填写模型名');
  const pack = tbPromptPack();
  const B = Math.max(1, Math.min(8, +SETTINGS.siliconflowBatch || 1));
  const C = Math.max(1, Math.min(4, +SETTINGS.siliconflowConcurrency || 1));
  const chunks = [];
  for (let i = 0; i < pages.length; i += B) chunks.push(pages.slice(i, i + B));
  const results = new Array(chunks.length);
  let done = 0;

  const doChunk = async (chunk, ci) => {
    const start = ci * B;
    if (onProgress) onProgress(`硅基流动：第 ${start + 1}-${start + chunk.length} 页 / 共 ${pages.length} 页（批 ${chunk.length}，并发 ${C}）`);
    const ck = OcrCache.key('siliconflow', chunk.map(p => p.dataUrl).join('|'), pack.version, model,
      { prompt: pack.key, preprocess: SETTINGS.ocrPreprocess, batch: chunk.length });
    const cached = OcrCache.get(ck);
    if (cached) {
      return { cacheHit: true, items: (cached.result.items || []).map(it => ({ ...it, page: start + (+it.page || 1) })), raw: cached.result.raw || '', usage: null, elapsedMs: 0 };
    }
    const content = [{ type: 'text', text: chunk.length > 1 ? `共 ${chunk.length} 页，请按顺序输出 pages 数组。\n` + prompt : prompt }];
    for (const p of chunk) content.push({ type: 'image_url', image_url: { url: await IMG.downscale(p.dataUrl, 2000) } });
    const body = { model, messages: [{ role: 'user', content }], max_tokens: 2048 * chunk.length, temperature: 0 };
    const r = await sfFetchJson('/chat/completions', body);
    OcrCalls.inc('siliconflow');
    const u = r.json.usage || {};
    OcrUsage.add('siliconflow', u);
    const text = (r.json.choices && r.json.choices[0] && r.json.choices[0].message && r.json.choices[0].message.content) || '';
    let items = [];
    try {
      const parsed = JSON.parse(String(text).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim());
      if (parsed && Array.isArray(parsed.pages) && parsed.pages.length) {
        parsed.pages.forEach((pg, k) => {
          const base = k + 1;
          normalizeOcrItems({ pages: [pg] }).forEach(it => items.push({ ...it, page: base }));
        });
      } else {
        items = normalizeOcrItems(parsed);
      }
    } catch (e) {
      items = parseNumberedText(text, { confidence: 0.7, needsReview: true });
    }
    /* 缓存存「相对批内页号」，命中时再加回起始偏移 */
    const rel = items.map(it => ({ ...it, page: Math.max(1, Math.min(chunk.length, +it.page || 1)) }));
    OcrCache.put(ck, 'siliconflow', { items: rel, raw: text });
    return {
      cacheHit: false,
      items: rel.map(it => ({ ...it, page: start + it.page })),
      raw: text, usage: u, elapsedMs: r.elapsedMs
    };
  };

  let next = 0;
  const worker = async () => {
    while (next < chunks.length) {
      const i = next++;
      results[i] = await doChunk(chunks[i], i);
      done++;
      if (onProgress) onProgress(`硅基流动：已完成 ${done}/${chunks.length} 批`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(C, chunks.length) }, worker));

  const all = [], raws = [];
  let usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  let elapsed = 0, cacheHits = 0;
  results.forEach(r => {
    if (!r) return;
    if (r.cacheHit) cacheHits++; else {
      elapsed += r.elapsedMs || 0;
      const u = r.usage || {};
      usage.prompt_tokens += +u.prompt_tokens || 0;
      usage.completion_tokens += +u.completion_tokens || 0;
      usage.total_tokens += +u.total_tokens || 0;
    }
    all.push(...(r.items || []));
    if (r.raw) raws.push(r.raw);
  });
  return {
    items: all, raw: raws.join('\n\n---\n\n'),
    provider: 'siliconflow', model,
    usage, elapsedMs: elapsed, promptVersion: pack.version,
    cacheHits, batchSize: B, concurrency: C, requestCount: results.filter(r => r && !r.cacheHit).length,
    warning: '硅基流动结果仅作候选；所有条目仍需人工确认，低置信度不会自动判错。'
  };
}

/* ---------------- 统一结果结构 ---------------- */
function tbToUnified(result, ctx = {}) {
  const items = (result && result.items) || [];
  const byPage = {};
  items.forEach(it => {
    const p = +it.page || 1;
    (byPage[p] = byPage[p] || []).push({
      questionNumber: it.qno == null ? null : it.qno,
      text: it.text == null ? '' : String(it.text),
      confidence: it.confidence == null ? null : +it.confidence,
      uncertainCharacters: it.uncertainCharacters || [],
      alternatives: it.alternatives || [],
      needsReview: !!it.needsReview
    });
  });
  const pages = Object.keys(byPage).sort((a, b) => a - b).map(p => ({ pageNo: +p, items: byPage[p] }));
  return {
    pages,
    items,
    raw: result && result.raw || '',
    usage: (result && result.usage) || null,
    elapsedMs: (result && result.elapsedMs) || 0,
    provider: (result && result.provider) || ctx.provider || '',
    model: (result && result.model) || ctx.model || '',
    promptVersion: (result && result.promptVersion) || ctx.promptVersion || ''
  };
}

/* ---------------- 降级链 ---------------- */
async function tbOcrWithFallback(opts = {}) {
  const chain = Array.isArray(opts.providers) ? opts.providers : (SETTINGS.ocrFallbackChain || []);
  const run = opts.run;
  const attempts = [];
  if (typeof run !== 'function') throw new Error('缺少执行函数');
  for (let ci = 0; ci < chain.length; ci++) {
    const p = chain[ci];
    const st = tbEngineStatus(p);
    const cloud = ['gemini', 'siliconflow', 'space'].includes(p);
    /* 第一项是用户显式点选的引擎，必须允许；只有「降级到后续云端引擎」才要求开关。
     * opts.primaryIsFallback=true 用于把整个链都当作降级链验证。 */
    if ((ci > 0 || opts.primaryIsFallback) && cloud && !SETTINGS.ocrAllowCloudFallback) {
      attempts.push({ provider: p, skipped: '未开启「允许降级到云端」，不自动切到可能收费的通道' });
      continue;
    }
    if (st.status === 'unavailable' || st.status === 'unconfigured') {
      attempts.push({ provider: p, skipped: st.reason });
      continue;
    }
    const b = OcrBudget.status();
    if (!b.ok) { attempts.push({ provider: p, skipped: `已达预算上限 ${b.limit} tokens` }); break; }
    const t0 = Date.now();
    try {
      const result = await run(p);
      attempts.push({ provider: p, ok: true, elapsedMs: Date.now() - t0 });
      return { ok: true, provider: p, result, attempts };
    } catch (e) {
      attempts.push({ provider: p, ok: false, error: e.message, elapsedMs: Date.now() - t0 });
    }
  }
  return { ok: false, attempts };
}

/* ---------------- 预处理：只作用于发送副本，原图不动 ---------------- */
async function tbPreprocessImage(dataUrl, opts = {}) {
  const notes = [];
  let img = dataUrl;
  const rot = +opts.rotate || 0;
  if (rot) { img = await IMG.rotate(img, rot); notes.push('旋转 ' + rot + '°'); }
  if (opts.perspective) {
    try {
      const corners = await IMG.autoEdge(img);
      if (corners && corners.length === 4) { img = await IMG.perspective(img, corners); notes.push('透视矫正'); }
      else notes.push('透视矫正跳过：未找到纸张四角');
    } catch (e) { notes.push('透视矫正跳过：' + e.message); }
  }
  if (opts.deshadow || opts.binarize) {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = img; });
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const ctx = c.getContext('2d'); ctx.drawImage(im, 0, 0);
    let data = ctx.getImageData(0, 0, c.width, c.height);
    if (opts.deshadow) {
      const b = document.createElement('canvas'); b.width = c.width; b.height = c.height;
      const bctx = b.getContext('2d'); bctx.filter = 'blur(16px)'; bctx.drawImage(im, 0, 0);
      const bg = bctx.getImageData(0, 0, c.width, c.height).data;
      const d = data.data;
      for (let i = 0; i < d.length; i += 4) {
        const bl = (bg[i] + bg[i + 1] + bg[i + 2]) / 3 || 1;
        const scale = 210 / bl;
        d[i] = Math.min(255, d[i] * scale); d[i + 1] = Math.min(255, d[i + 1] * scale); d[i + 2] = Math.min(255, d[i + 2] * scale);
      }
      notes.push('去阴影');
    }
    if (opts.binarize) {
      const d = data.data; let sum = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { sum += (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114); n++; }
      const th = (sum / Math.max(1, n)) * 0.86;
      for (let i = 0; i < d.length; i += 4) {
        const g = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
        const v = g < th ? 0 : 255;
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      notes.push('二值化');
    }
    ctx.putImageData(data, 0, 0);
    img = c.toDataURL('image/jpeg', 0.92);
  }
  return { dataUrl: img, notes };
}

async function tbPreprocessPages(pages, opts = {}) {
  const out = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const r = await tbPreprocessImage(p.dataUrl, opts);
    if (opts.columns) {
      const im = await new Promise((res, rej) => { const x = new Image(); x.onload = () => res(x); x.onerror = rej; x.src = r.dataUrl; });
      for (const [label, sx] of [['left', 0], ['right', Math.floor(im.width / 2)]]) {
        const c = document.createElement('canvas'); c.width = Math.floor(im.width / 2); c.height = im.height;
        c.getContext('2d').drawImage(im, sx, 0, c.width, c.height, 0, 0, c.width, c.height);
        out.push({ dataUrl: c.toDataURL('image/jpeg', 0.92), sourcePage: i + 1, column: label, notes: r.notes.concat(['按栏裁切:' + label]) });
      }
    } else {
      out.push({ dataUrl: r.dataUrl, sourcePage: i + 1, column: '', notes: r.notes });
    }
  }
  return out;
}

/* ---------------- 文本差异（双引擎对比） ---------------- */
function tbDiffLines(a, b) {
  const A = String(a || '').split('\n'), B = String(b || '').split('\n');
  const n = Math.max(A.length, B.length), rows = [];
  for (let i = 0; i < n; i++) {
    const x = A[i] == null ? '' : A[i], y = B[i] == null ? '' : B[i];
    rows.push({ i: i + 1, a: x, b: y, same: x === y });
  }
  return rows;
}

/* ---------------- 真实模型列表：视觉筛选 + 状态留痕 ---------------- */
function tbVisionModel(id) {
  return /(vl|vision|multimodal|omni|internvl|llava|minicpm-v|glm-?4v|qvq|ocr|dots)/i.test(String(id || ''));
}
/* 能看图不等于能聊天：Embedding / Reranker / Captioner 不能作为 OCR 候选 */
function tbVisionChatModel(id) {
  return tbVisionModel(id) && !/(embedding|reranker|captioner)/i.test(String(id || ''));
}
const SfModelRegistry = {
  key: 'evlab.sf.models.v1',
  load() { try { return JSON.parse(localStorage.getItem(this.key) || '{}'); } catch (e) { return {}; } },
  save(obj) { try { localStorage.setItem(this.key, JSON.stringify(obj)); } catch (e) { } },
  put(meta) { const all = this.load(); all[meta.id] = meta; this.save(all); return all; },
  mark(id, status, detail) {
    const all = this.load();
    const m = all[id] || { id, vision: tbVisionModel(id) };
    m.status = status; m.detail = String(detail || '').slice(0, 240); m.testedAt = Date.now();
    all[id] = m; this.save(all); return m;
  }
};

async function sfListVisionModels() {
  const r = await sfListModels();
  const reg = SfModelRegistry.load();
  const all = r.models.map(id => {
    const old = reg[id] || {};
    return { id, vision: tbVisionModel(id), status: old.status || 'untested', testedAt: old.testedAt || null, detail: old.detail || '' };
  });
  all.forEach(m => { m.chat = tbVisionChatModel(m.id); });
  const out = {
    fetchedAt: Date.now(), total: all.length,
    vision: all.filter(m => m.vision),
    chatVision: all.filter(m => m.chat),
    textOnly: all.filter(m => !m.vision).map(m => m.id),
    nonChatVision: all.filter(m => m.vision && !m.chat).map(m => m.id),
    all
  };
  all.forEach(m => SfModelRegistry.put({ ...m }));
  return out;
}

/* 用真实接口测试某个模型（极小图 + 极少输出），只记录状态，不冒充识别准确率 */
async function sfTestModel(id) {
  if (!id) throw new Error('未选择模型');
  if (SETTINGS.localOnly) throw new Error('当前为纯本地模式，已拒绝云端调用');
  const model = String(id).trim();
  if (!tbVisionChatModel(model)) throw new Error('该模型不是可聊天的视觉模型，已拒绝作为 OCR 候选：' + model);
  /* Qwen3-VL 要求图像长宽 >28px；用 64×64 真实画布，不用 8×8 占位图 */
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#111'; g.font = '20px serif'; g.fillText('OK', 12, 40);
  const tiny = cv.toDataURL('image/png');
  const t0 = Date.now();
  try {
    const r = await sfFetchJson('/chat/completions', {
      model, max_tokens: 8, temperature: 0,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply with OK only.' }, { type: 'image_url', image_url: { url: tiny } }] }]
    });
    const text = (r.json.choices && r.json.choices[0] && r.json.choices[0].message && r.json.choices[0].message.content) || '';
    const meta = SfModelRegistry.mark(model, 'available', 'HTTP ' + r.status + ' · ' + text.slice(0, 80));
    return { ok: true, model, status: r.status, text, elapsedMs: Date.now() - t0, usage: r.json.usage || null, meta };
  } catch (e) {
    SfModelRegistry.mark(model, 'error', e.message);
    throw e;
  }
}
