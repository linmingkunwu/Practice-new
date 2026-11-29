import fs from 'fs';
const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = 'E:/Git/english-vocab-lab/test-shots/gemini-raw';
const IMG_DIR = 'E:/Git/english-vocab-lab/test-shots/real-book';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(BASE + '/json/list')).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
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
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(5000);

const key = fs.readFileSync('C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt', 'utf8').trim();
const MODEL = (process.env.MODEL || '').trim();
await ev(`sessionStorage.setItem('evlab.key.gemini', ${JSON.stringify(key)}); if (${JSON.stringify(MODEL)}) SETTINGS.geminiModel = ${JSON.stringify(MODEL)}; 1`);
const env = await ev(`({ model: SETTINGS.geminiModel, endpoint: SETTINGS.geminiEndpoint, allow: SETTINGS.allowCloudUpload, promptLen: tbOcrPrompt().length })`);
console.log('ENV', JSON.stringify(env));

const PAD = (n) => String(n).padStart(3, '0');
const pages = (process.env.PAGES || '4,5,6,10,20,50').split(',').map(Number).filter(Boolean);
const FORCE = process.env.FORCE === '1';
const SPLIT = process.env.SPLIT === '1';
const TIMEOUT = +(process.env.TIMEOUT || 0);
const SPLIT_PAGES = new Set((process.env.SPLIT_PAGES || '6,10,20').split(',').map(Number));
fs.mkdirSync(OUT, { recursive: true });

async function injectImage(fp) {
  const b64 = fs.readFileSync(fp).toString('base64');
  await ev(`window.__IMG=''`);
  for (let i = 0; i < b64.length; i += 300000) {
    await ev(`window.__IMG += ${JSON.stringify(b64.slice(i, i + 300000))}`);
  }
  return b64.length;
}

async function callPage(pno, label, fp, columnHint) {
  const t0 = Date.now();
  try {
    const chars = await injectImage(fp);
    console.log(`  ${label} 注入 ${chars} chars，开始真实调用`);
    const r = await ev(`(async () => {
      const dataUrl = 'data:image/jpeg;base64,' + window.__IMG;
      window.__ST = [];
      const out = await tbGeminiPage({ pageNo: ${pno}, printedPage: null, id: 'probe-${label}' }, {}, dataUrl, {
        onStatus: (s, m) => { window.__ST.push([s, m]); }${columnHint ? `,\n        columnHint: ${JSON.stringify(columnHint)}` : ''}${TIMEOUT ? `,\n        timeoutMs: ${TIMEOUT}` : ''}
      });
      return { raw: out.raw, usage: out.usage, model: out.model, attempts: out.attempts, elapsedMs: out.elapsedMs, pageType: out.pageType, finishReason: out.finishReason, parsed: out.parsed, statuses: window.__ST };
    })()`);
    return { ok: true, ...r, wallMs: Date.now() - t0 };
  } catch (e) {
    return { ok: false, error: String(e.message).slice(0, 700), wallMs: Date.now() - t0 };
  }
}

function sumUsage(a, b) {
  if (!a && !b) return null;
  const keys = ['promptTokenCount', 'candidatesTokenCount', 'thoughtsTokenCount', 'totalTokenCount'];
  const out = {};
  for (const k of keys) out[k] = (+(a?.[k] || 0)) + (+(b?.[k] || 0));
  return out;
}

function saveResponse(pno, tag, r) {
  const stem = tag === 'full' ? `p${PAD(pno)}` : `p${PAD(pno)}-${tag}`;
  fs.writeFileSync(`${OUT}/${stem}.response.json`,
    JSON.stringify({ candidates: [{ content: { parts: [{ text: r.raw }] }, finishReason: r.finishReason }], usageMetadata: r.usage }, null, 1));
  fs.writeFileSync(`${OUT}/${stem}.model-text.txt`, r.raw || '');
  return stem;
}

const results = [];
for (const pno of pages) {
  const metaPath = `${OUT}/p${PAD(pno)}.meta.json`;
  if (!FORCE && fs.existsSync(metaPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (prev.status === 'PASS') { console.log(`  SKIP p${pno}（已有 PASS）`); results.push(prev); continue; }
    } catch (e) { }
  }
  const useSplit = SPLIT && SPLIT_PAGES.has(pno);
  let meta;
  if (useSplit) {
    const L = await callPage(pno, 'L', `${IMG_DIR}/split/p${PAD(pno)}-L.jpg`,
      '这一张是从双栏页面按中线裁出的左栏图像，只识别这一栏内的词条，column 统一填 "left"；不要识别右侧内容。');
    const R = L.ok ? await callPage(pno, 'R', `${IMG_DIR}/split/p${PAD(pno)}-R.jpg`,
      '这一张是从双栏页面按中线裁出的右栏图像，只识别这一栏内的词条，column 统一填 "right"；不要识别左侧内容。')
      : { ok: false, error: 'left column failed', parsed: null, usage: null };
    const ok = L.ok && R.ok;
    if (L.ok) saveResponse(pno, 'L', L);
    if (R.ok) saveResponse(pno, 'R', R);
    let entries = [...((L.parsed?.entries) || []), ...((R.parsed?.entries) || [])];
    // 左右栏分别识别会产生跨栏重复（如同一个词的标题在左栏、释义在右栏），
    // 调用应用内同一份合并函数，避免两边逻辑分叉。
    let duplicatesMerged = 0;
    try {
      const mr = await ev(`tbMergeDuplicateEntries(${JSON.stringify(entries)})`);
      if (mr && Array.isArray(mr.entries)) { entries = mr.entries; duplicatesMerged = mr.duplicatesMerged || 0; }
    } catch (e) { console.log('  merge failed:', String(e.message).slice(0, 160)); }
    const rank = (c) => c === 'left' ? 0 : c === 'right' ? 2 : 1;
    entries.sort((a, b) => (rank(a.column) - rank(b.column)) || ((a.order || 0) - (b.order || 0)));
    entries.forEach((e, i) => { e.order = i + 1; });
    const merged = {
      pageType: L.parsed?.pageType || R.parsed?.pageType, entries,
      printedPage: L.parsed?.printedPage ?? R.parsed?.printedPage ?? null,
      duplicatesRemoved: (L.parsed?.duplicatesRemoved || 0) + (R.parsed?.duplicatesRemoved || 0) + duplicatesMerged,
      duplicatesMerged,
      rejected: [...((L.parsed?.rejected) || []), ...((R.parsed?.rejected) || [])],
      rawEntryCount: (L.parsed?.rawEntryCount || 0) + (R.parsed?.rawEntryCount || 0),
      noWordSkipped: (L.parsed?.noWordSkipped || 0) + (R.parsed?.noWordSkipped || 0),
      continuation: R.parsed?.continuation || null,
      toc: L.parsed?.toc || [], headings: L.parsed?.headings || []
    };
    if (ok) fs.writeFileSync(`${OUT}/p${PAD(pno)}.app-parsed.json`, JSON.stringify(merged, null, 1));
    meta = {
      page: pno, split: true, model: env.model, endpoint: env.endpoint,
      status: ok ? 'PASS' : 'BLOCKED', error: ok ? null : (L.error || R.error),
      elapsedMs: (L.wallMs || 0) + (R.wallMs || 0), entryCount: entries.length,
      pageType: merged.pageType, usage: sumUsage(L.usage, R.usage),
      attempts: { left: L.attempts, right: R.attempts },
      left: { ok: L.ok, error: L.error || null, entries: (L.parsed?.entries || []).length, wallMs: L.wallMs },
      right: { ok: R.ok, error: R.error || null, entries: (R.parsed?.entries || []).length, wallMs: R.wallMs }
    };
    console.log(`  ${ok ? 'PASS' : 'BLOCKED'} p${pno} 分栏：L=${L.ok ? (L.parsed?.entries || []).length : 'ERR'} R=${R.ok ? (R.parsed?.entries || []).length : 'ERR'} 词条=${entries.length} ${meta.elapsedMs}ms`);
  } else {
    const r = await callPage(pno, 'full', `${IMG_DIR}/p${PAD(pno)}.jpg`);
    if (r.ok) {
      saveResponse(pno, 'full', r);
      fs.writeFileSync(`${OUT}/p${PAD(pno)}.app-parsed.json`, JSON.stringify(r.parsed, null, 1));
    }
    meta = {
      page: pno, split: false, model: env.model, endpoint: env.endpoint,
      status: r.ok ? 'PASS' : 'BLOCKED', error: r.ok ? null : r.error,
      elapsedMs: r.wallMs, attempts: r.attempts, usage: r.usage || null,
      pageType: r.parsed?.pageType || r.pageType || null,
      entryCount: (r.parsed?.entries || []).length,
      duplicatesRemoved: r.parsed?.duplicatesRemoved, rawEntryCount: r.parsed?.rawEntryCount
    };
    console.log(`  ${r.ok ? 'PASS' : 'BLOCKED'} p${pno}：词条=${meta.entryCount} pageType=${meta.pageType} ${meta.elapsedMs}ms${r.ok ? '' : ' err=' + r.error}`);
  }
  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 1));
  results.push(meta);
}

const summaryPath = `${OUT}/run-summary.json`;
let allResults = results.slice();
if (fs.existsSync(summaryPath)) {
  try {
    const old = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
    const byPage = new Map((old.results || []).map(r => [r.page, r]));
    for (const r of results) byPage.set(r.page, r);
    allResults = [...byPage.values()].sort((a, b) => a.page - b.page);
  } catch (e) { }
}
fs.writeFileSync(summaryPath, JSON.stringify({
  runAt: new Date().toISOString(), via: 'browser(Runtime.evaluate -> tbGeminiPage)',
  endpoint: env.endpoint, model: env.model, split: SPLIT,
  prompt: { length: env.promptLen }, pages: [4, 5, 6, 10, 20, 50],
  note: '通过浏览器网络栈真实调用 Gemini；Node/curl 的受限代理不可用于 Google API。',
  results: allResults
}, null, 1));

const ok = allResults.filter(x => x.status === 'PASS').length;
console.log(`\n=== BROWSER RUN SUMMARY === PASS=${ok} / ${allResults.length}`);
if (errs.length) console.log('PAGE-ERRORS', errs.slice(0, 3));
await ev(`sessionStorage.removeItem('evlab.key.gemini'); 1`);
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
