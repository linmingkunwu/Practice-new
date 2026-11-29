import fs from 'fs';
const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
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
  if (r.exceptionDetails) return { __err: (r.exceptionDetails.exception?.description || r.exceptionDetails.text || '').slice(0, 200) };
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html#/settings' });
await sleep(5000);

const checks = [];
const ck = (name, cond, detail) => checks.push({ name, ok: !!cond, detail: String(detail).slice(0, 240) });

const href = await ev('location.href');
const ready = await ev('document.readyState');
const btn = await ev("!!document.querySelector('#ocr-gemini-test')");
const ctrls = await ev("!!(document.querySelector('#ocr-price')&&document.querySelector('#ocr-remaining')&&document.querySelector('#ocr-estimate')&&document.querySelector('#ocr-usage-requests')&&document.querySelector('#ocr-usage-tokens'))");
const promptLen = await ev("typeof tbOcrPrompt==='function'?tbOcrPrompt().length:-1");
const hasCol = await ev("typeof tbOcrPrompt==='function'?tbOcrPrompt().includes('跨栏词条'):false");
const hasExam = await ev("typeof tbOcrPrompt==='function'?tbOcrPrompt().includes('专四真题'):false");

ck('页面已加载为设置页', String(href).includes('#/settings') && ready === 'complete', href + ' / ' + ready);
ck('设置页存在 Gemini 连接测试按钮', btn === true, btn);
ck('设置页存在用量与成本估算控件', ctrls === true, ctrls);
ck('提示词含跨栏规则', hasCol === true && promptLen > 3000, promptLen);
ck('提示词含真题框排除规则', hasExam === true, promptLen);

// 1) 未填 Key 时应给出明确提示
const noKey = await ev(`(async () => { document.querySelector('#ocr-gemini-test').click(); await new Promise(r=>setTimeout(r,600)); return document.querySelector('#ocr-gemini-test-msg').textContent.trim(); })()`);
ck('未填 Key 点击测试给出明确提示', /API Key/.test(String(noKey)), noKey);

// 2) 填入会话 Key 后真实点击测试：网络阻断时应给出可读的失败原因
const key = fs.readFileSync('C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt', 'utf8').trim();
await ev(`sessionStorage.setItem('evlab.key.gemini', ${JSON.stringify(key)}); 1`);
const msg = await ev(`(async () => {
  document.querySelector('#ocr-gemini-test').click();
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    await new Promise(r => setTimeout(r, 500));
    const m = document.querySelector('#ocr-gemini-test-msg').textContent.trim();
    if (m && !m.includes('正在连接')) return m;
  }
  return document.querySelector('#ocr-gemini-test-msg').textContent.trim();
})()`);
ck('真实点击后返回可读的失败原因', /失败|超时|无法连接/.test(String(msg)), msg);

// 3) 用量统计对象可用
const usageOk = await ev("(() => { const t = GeminiUsage.totals(); return typeof t.requests==='number' && typeof t.totalTokens==='number'; })()");
ck('用量统计对象可用', usageOk === true, usageOk);

// 4) 无真实数据时成本估算明确说明无法估算
const est = await ev(`(async () => { document.querySelector('#ocr-estimate').click(); await new Promise(r=>setTimeout(r,400)); return document.querySelector('#ocr-estimate-msg').textContent.trim(); })()`);
ck('无真实数据时成本估算明确说明无法估算', /尚无真实调用数据/.test(String(est)), est);

await ev(`sessionStorage.removeItem('evlab.key.gemini'); 1`);

const pass = checks.filter(c => c.ok).length;
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/gemini-ui-smoke.json',
  JSON.stringify({ checks, pass, total: checks.length, errs }, null, 1));
console.log(`UI-SMOKE ${pass}/${checks.length} PASS`);
for (const c of checks) if (!c.ok) console.log('  FAIL', c.name, '=>', c.detail);
if (errs.length) console.log('  PAGE-ERRORS', errs.slice(0, 3));
try { await send('Browser.close'); } catch (e) { }
process.exit(pass === checks.length ? 0 : 1);
