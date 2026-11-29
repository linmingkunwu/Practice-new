import fs from 'fs';
const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const list = await (await fetch(BASE + '/json/list')).json();
const target = list.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(3500);

// 不发起任何真实网络请求：patch fetch 在真正联网前抛出，仅捕获请求体。
const out = await ev(`(async () => {
  const captured = [];
  const realFetch = window.fetch;
  window.fetch = async (url, opt) => {
    captured.push({ url: String(url), body: opt && opt.body ? String(opt.body) : '' , headers: opt && opt.headers ? Object.keys(opt.headers) : [] });
    throw new Error('BLOCKED_BY_TEST');
  };
  sessionStorage.setItem('evlab.key.gemini', 'TEST-NOT-REAL-KEY');
  SETTINGS.geminiModel = 'gemini-3.5-flash-lite';
  SETTINGS.allowCloudUpload = true;
  // 生成一张真实可解码的小图，确保请求体能构造到 fetch 阶段
  const cv = document.createElement('canvas'); cv.width = 40; cv.height = 40;
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, 40, 40);
  cx.fillStyle = '#000'; cx.font = '12px sans-serif'; cx.fillText('test', 2, 20);
  const imgUrl = cv.toDataURL('image/jpeg', 0.8);
  const before = [];
  for (const add of [false, true]) {
    GEMINI_NO_THINKING.delete('gemini-3.5-flash-lite');
    if (add) GEMINI_NO_THINKING.add('gemini-3.5-flash-lite');
    captured.length = 0;
    try {
      await tbGeminiPage({ pageNo: 1, id: 'verify' }, {}, imgUrl, { timeoutMs: 15000 });
    } catch (e) { }
    const b = captured[0] ? captured[0].body : '';
    before.push({ modelRegisteredNoThinking: add, hasThinkingConfig: b.includes('thinkingConfig'), urlHasKey: /[?&]key=/.test(captured[0] ? captured[0].url : ''), headerKeys: captured[0] ? captured[0].headers : [] });
  }
  window.fetch = realFetch;
  sessionStorage.removeItem('evlab.key.gemini');
  return { before };
})()`);
console.log(JSON.stringify(out, null, 1));
const a = out.before[0], b = out.before[1];
const checks = [
  { name: '未登记时首次请求带 thinkingConfig（保留自适应）', ok: a.hasThinkingConfig === true },
  { name: '已登记拒绝后请求不再带 thinkingConfig', ok: b.hasThinkingConfig === false },
  { name: 'URL 不含 key 查询参数', ok: a.urlHasKey === false && b.urlHasKey === false },
  { name: '请求头包含 x-goog-api-key', ok: (a.headerKeys || []).includes('x-goog-api-key') && (b.headerKeys || []).includes('x-goog-api-key') },
];
console.log('\nTHINKING-VERIFY');
for (const c of checks) console.log(' ', c.ok ? 'PASS' : 'FAIL', c.name);
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/batch20/thinking-verify.json', JSON.stringify({ checks, raw: out }, null, 1));
try { await send('Browser.close'); } catch (e) { }
process.exit(checks.every(c => c.ok) ? 0 : 1);
