// 诊断 gemini-3.5-flash-lite 对图片请求的 400 原因：逐参数二分。
import fs from 'fs';
const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(BASE + '/json/list')).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params }));
});
const ev = async (expr, timeoutMs = 120000) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true, timeout: timeoutMs });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(4000);

const key = fs.readFileSync('C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt', 'utf8').trim();
await ev(`sessionStorage.setItem('evlab.key.gemini', ${JSON.stringify(key)}); 1`);

// 注入一张小图（p006 左栏缩到 900 长边，控制 token 与变量）
const b64 = fs.readFileSync('E:/Git/english-vocab-lab/test-shots/real-book/split/p006-L.jpg').toString('base64');
await ev(`window.__IMG=''`);
for (let i = 0; i < b64.length; i += 300000) await ev(`window.__IMG += ${JSON.stringify(b64.slice(i, i + 300000))}`);

const out = await ev(`(async () => {
  const key = sessionStorage.getItem('evlab.key.gemini');
  const base = SETTINGS.geminiEndpoint.replace(/\\/+$/, '');
  const model = 'gemini-3.5-flash-lite';
  const img = window.__IMG.slice(0, 60000); // 小图足够诊断
  const mk = (opts) => JSON.stringify({
    contents: [{ role: 'user', parts: [
      { text: 'What is the first English word visible in this image? Reply with just the word.' },
      ...(opts.image ? [{ inline_data: { mime_type: 'image/jpeg', data: img } }] : [])
    ]}],
    generationConfig: Object.assign(
      { temperature: 0, maxOutputTokens: 64 },
      opts.thinking ? { thinkingConfig: { thinkingBudget: 0 } } : {},
      opts.mime ? { responseMimeType: 'application/json' } : {},
      opts.maxTokens ? { maxOutputTokens: 16384 } : {}
    )
  });
  const variants = [
    ['text+thinking', mk({ image: false, thinking: true, mime: false })],
    ['image-plain',   mk({ image: true, thinking: false, mime: false })],
    ['image+thinking',mk({ image: true, thinking: true, mime: false })],
    ['image+mime',    mk({ image: true, thinking: false, mime: true })],
    ['image+thinking+mime+maxTok', mk({ image: true, thinking: true, mime: true, maxTokens: true })]
  ];
  const results = [];
  for (const [name, payload] of variants) {
    const t0 = Date.now();
    try {
      const r = await fetch(base + '/models/' + model + ':generateContent?key=' + encodeURIComponent(key), {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: payload
      });
      const body = await r.text();
      let text = '';
      try { const d = JSON.parse(body); text = (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''); } catch (e) {}
      results.push({ name, status: r.status, ms: Date.now() - t0, text: text.slice(0, 80), err: r.ok ? null : body.slice(0, 400) });
    } catch (e) { results.push({ name, status: 0, ms: Date.now() - t0, err: String(e.message || e).slice(0, 200) }); }
  }
  return results;
})()`, 300000);

for (const r of out) {
  console.log(`${r.name.padEnd(30)} HTTP ${r.status} ${r.ms}ms ${r.text ? '| ' + r.text : ''}`);
  if (!r.status || (r.status >= 400)) console.log('   err:', String(r.err).replace(/\n/g, ' ').slice(0, 300));
}
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/gemini-raw/dbg3.json', JSON.stringify(out, null, 1));
await ev(`sessionStorage.removeItem('evlab.key.gemini'); 1`);
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
