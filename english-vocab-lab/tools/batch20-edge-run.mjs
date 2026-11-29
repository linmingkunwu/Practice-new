import fs from 'fs';
import path from 'path';

/* 跨页边缘复核：对相邻页边缘区域做真实 Gemini 视觉核对
 *
 * 与单页 OCR 的区别：
 *  - 输入不是整页，而是「上页左右栏底部 + 下页左右栏顶部」4 张裁切图（含原始坐标）
 *  - 任务只是判定「下一页顶部文本是否延续上页末词条」并逐字抄录，不重做整页识别
 *  - 因此能拿到单页 OCR 漏掉的页首续文（模型在整页任务里不输出这类无词头文本）
 *
 * 真实调用 tbGeminiEdgeReview()，走浏览器网络栈；无 Mock / 无固定文本。
 * 逐组落盘原始模型文本、解析结果、token、耗时、尝试次数；manifest 支持断点续传。
 * 上页没有词条的组直接跳过并记录理由（不存在词条续接）。
 */

const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = 'E:/Git/english-vocab-lab/test-shots/batch20';
const EDGE = path.join(ROOT, 'edge');
const RAW = path.join(EDGE, 'raw');
const MANIFEST = path.join(EDGE, 'edge-manifest.json');
const CROPS = path.join(EDGE, 'edge-crops.json');
const MODEL = (process.env.MODEL || '').trim();
const FORCE = process.env.FORCE === '1';
const PAUSE_AFTER = +(process.env.PAUSE_AFTER || 0);
const TIMEOUT = +(process.env.TIMEOUT || 150000);
const GAP_MS = +(process.env.GAP_MS || 1200);
const ONLY = (process.env.PAIRS || '').trim();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

fs.mkdirSync(RAW, { recursive: true });
const crops = JSON.parse(fs.readFileSync(CROPS, 'utf8'));
const parsedPages = {};
const PAD = (n) => String(n).padStart(3, '0');
for (let p = 6; p <= 25; p++) {
  const fp = path.join(ROOT, 'raw', `p${PAD(p)}.app-parsed.json`);
  if (fs.existsSync(fp)) parsedPages[p] = JSON.parse(fs.readFileSync(fp, 'utf8'));
}

const list = await (await fetch(BASE + '/json/list')).json();
const target = list.find(t => t.type === 'page');
if (!target) { console.error('no page target'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errs = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const p = pend.get(m.id); pend.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') {
    errs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id; pend.set(i, { resolve, reject });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(4500);

const keyPath = 'C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt';
if (!fs.existsSync(keyPath)) { console.error('缺少 API Key 文件：' + keyPath); process.exit(1); }
const key = fs.readFileSync(keyPath, 'utf8').trim();
await ev(`sessionStorage.setItem('evlab.key.gemini', ${JSON.stringify(key)}); if (${JSON.stringify(MODEL)}) SETTINGS.geminiModel = ${JSON.stringify(MODEL)}; 1`);
const env = await ev(`({ model: SETTINGS.geminiModel, endpoint: SETTINGS.geminiEndpoint, allow: SETTINGS.allowCloudUpload, promptLen: tbEdgePrompt().length })`);
console.log('ENV', JSON.stringify(env));
if (!env.allow) { console.error('allowCloudUpload=false，无法真实上传'); process.exit(1); }
// gemini-3.5-flash-lite 已实测拒绝 thinkingConfig（400）。预登记后本进程不再每组白跑一次 400；
// 若换成别的模型，该模型是否接受 thinkingConfig 只在第一次真实请求时探测，不影响正确性。
await ev(`try { GEMINI_NO_THINKING.add(SETTINGS.geminiModel); } catch (e) { }; 1`);

let manifest = { runAt: null, model: env.model, pairs: {}, totals: {} };
if (fs.existsSync(MANIFEST)) {
  try {
    const old = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
    manifest = { ...old, pairs: old.pairs || {} };
    manifest.model = env.model;
  } catch (e) { console.log('manifest 读取失败，重建', e.message); }
}
const save = () => {
  manifest.updatedAt = new Date().toISOString();
  manifest.model = env.model;
  const vals = Object.values(manifest.pairs);
  manifest.totals = {
    pairs: vals.length,
    pass: vals.filter(v => v.status === 'PASS').length,
    fail: vals.filter(v => v.status === 'FAIL').length,
    skipped: vals.filter(v => v.status === 'SKIP').length,
    requests: vals.reduce((a, v) => a + (v.attempts || 0), 0),
    retries: vals.reduce((a, v) => a + Math.max(0, (v.attempts || 1) - 1), 0),
    promptTokens: vals.reduce((a, v) => a + ((v.usage && v.usage.promptTokenCount) || 0), 0),
    outputTokens: vals.reduce((a, v) => a + ((v.usage && v.usage.candidatesTokenCount) || 0), 0),
    totalTokens: vals.reduce((a, v) => a + ((v.usage && v.usage.totalTokenCount) || 0), 0),
    totalWallMs: vals.reduce((a, v) => a + (v.wallMs || 0), 0),
  };
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
};

const brief = (e) => ({
  word: e.word || '', phonetic: e.phonetic || '', pos: e.pos || '',
  meaning: String(e.meaning || '').slice(0, 300),
  definition: String(e.definition || '').slice(0, 200),
  example: String(e.example || '').slice(0, 300),
  column: e.column || '', originalOrder: e.originalOrder
});

const want = ONLY
  ? ONLY.split(',').map(s => s.trim()).filter(Boolean).map(s => { const [a, b] = s.split('-').map(Number); return { prev: a, cur: b }; })
  : crops.pairs.map(p => ({ prev: p.prev, cur: p.cur }));

let ranThisProcess = 0;
for (const { prev, cur } of want) {
  const k = `${prev}-${cur}`;
  const rec = manifest.pairs[k];
  if (!FORCE && rec && rec.status === 'PASS') { console.log(`  SKIP ${k}（已有 PASS）`); continue; }
  if (PAUSE_AFTER && ranThisProcess >= PAUSE_AFTER) { console.log(`  已按 PAUSE_AFTER=${PAUSE_AFTER} 暂停`); break; }

  const pair = crops.pairs.find(p => p.prev === prev && p.cur === cur);
  if (!pair) { manifest.pairs[k] = { prev, cur, status: 'FAIL', error: 'crop pair not found', at: new Date().toISOString() }; save(); continue; }

  const prevEntries = ((parsedPages[prev] || {}).entries) || [];
  const curEntries = ((parsedPages[cur] || {}).entries) || [];
  if (!prevEntries.length) {
    manifest.pairs[k] = {
      prev, cur, status: 'SKIP', reason: 'prev-page-has-no-entries',
      note: '上页无词汇词条，不存在词条跨页续接；未消耗 API。',
      at: new Date().toISOString()
    };
    console.log(`  SKIP ${k} 上页无词条`);
    save(); continue;
  }

  const regions = [];
  for (const c of pair.crops) {
    const fp = path.join(EDGE, 'crops', c.file);
    if (!fs.existsSync(fp)) throw new Error('裁切文件缺失：' + fp);
    regions.push({
      key: c.key, side: c.side, edge: c.edge, page: c.page,
      x: c.x, y: c.y, w: c.w, h: c.h, blank: !!c.blank, sha256: c.sha256,
      b64: fs.readFileSync(fp).toString('base64')
    });
  }
  const payload = {
    prevPageNo: prev, curPageNo: cur, regions,
    prevTailText: JSON.stringify(prevEntries.slice(-2).map(brief), null, 1),
    curHeadText: JSON.stringify(curEntries.slice(0, 3).map(brief), null, 1)
  };

  const t0 = Date.now();
  const blob = JSON.stringify(payload);
  await ev(`window.__E=''; 1`);
  for (let i = 0; i < blob.length; i += 200000) {
    await ev(`window.__E += ${JSON.stringify(blob.slice(i, i + 200000))}`);
  }
  console.log(`  ${k} 注入 ${Math.round(blob.length / 1024)} KB（4 张裁切图），开始真实调用…`);

  let r;
  try {
    r = await ev(`(async () => {
      const P = JSON.parse(window.__E);
      P.regions.forEach(x => { x.dataUrl = 'data:image/png;base64,' + x.b64; delete x.b64; });
      const out = await tbGeminiEdgeReview(P, { timeoutMs: ${TIMEOUT} });
      return { text: out.text, usage: out.usage, model: out.model, attempts: out.attempts,
        elapsedMs: out.elapsedMs, finishReason: out.finishReason, parsed: out.parsed };
    })()`);
  } catch (e) {
    r = { __err: String(e.message).slice(0, 1500) };
  }
  const wallMs = Date.now() - t0;
  ranThisProcess++;
  const stem = `g${PAD(prev)}_${PAD(cur)}`;

  if (r.__err) {
    fs.writeFileSync(path.join(RAW, `${stem}.error.txt`), r.__err);
    manifest.pairs[k] = { prev, cur, status: 'FAIL', error: r.__err, wallMs, at: new Date().toISOString() };
    console.log(`  FAIL ${k} ${wallMs}ms ${r.__err.slice(0, 180)}`);
    save();
    if (GAP_MS) await sleep(GAP_MS);
    continue;
  }

  // 返回了文本但 JSON 不合法：原文必须落盘，否则无法诊断也无法人工修复
  if (r.parseError) {
    fs.writeFileSync(path.join(RAW, `${stem}.model-text.txt`), r.text || '');
    fs.writeFileSync(path.join(RAW, `${stem}.parse-error.txt`), r.parseError);
    manifest.pairs[k] = {
      prev, cur, status: 'FAIL_PARSE', error: r.parseError, model: r.model,
      attempts: r.attempts, elapsedMs: r.elapsedMs, wallMs,
      usage: r.usage ? {
        promptTokenCount: +(r.usage.promptTokenCount || 0),
        candidatesTokenCount: +(r.usage.candidatesTokenCount || 0),
        totalTokenCount: +(r.usage.totalTokenCount || 0)
      } : null,
      at: new Date().toISOString()
    };
    console.log(`  FAIL_PARSE ${k} ${wallMs}ms ${r.parseError.slice(0, 160)}`);
    save();
    if (GAP_MS) await sleep(GAP_MS);
    continue;
  }

  fs.writeFileSync(path.join(RAW, `${stem}.response.json`), JSON.stringify({
    candidates: [{ content: { parts: [{ text: r.text }] }, finishReason: r.finishReason }],
    usageMetadata: r.usage
  }, null, 1));
  fs.writeFileSync(path.join(RAW, `${stem}.model-text.txt`), r.text || '');
  fs.writeFileSync(path.join(RAW, `${stem}.parsed.json`), JSON.stringify(r.parsed, null, 1));

  manifest.pairs[k] = {
    prev, cur, status: 'PASS', model: r.model,
    attempts: r.attempts, retries: Math.max(0, (+r.attempts || 1) - 1),
    usage: r.usage ? {
      promptTokenCount: +(r.usage.promptTokenCount || 0),
      candidatesTokenCount: +(r.usage.candidatesTokenCount || 0),
      totalTokenCount: +(r.usage.totalTokenCount || 0)
    } : null,
    elapsedMs: r.elapsedMs, wallMs, finishReason: r.finishReason,
    counts: r.parsed && r.parsed.counts,
    cropSha: regions.map(x => x.sha256),
    at: new Date().toISOString()
  };
  console.log(`  PASS ${k} attempts=${r.attempts} ${wallMs}ms tokens=${(r.usage && r.usage.totalTokenCount) || '?'} ` +
    `continuations=${r.parsed && r.parsed.counts ? r.parsed.counts.continuations : '?'} possible=${r.parsed && r.parsed.counts ? r.parsed.counts.possible : '?'}`);
  save();
  if (GAP_MS) await sleep(GAP_MS);
}

manifest.runAt = manifest.runAt || new Date().toISOString();
save();
console.log('\n=== EDGE RUN ===', JSON.stringify(manifest.totals));
if (errs.length) console.log('PAGE-ERRORS', errs.slice(0, 3));
await ev(`sessionStorage.removeItem('evlab.key.gemini'); 1`);
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
