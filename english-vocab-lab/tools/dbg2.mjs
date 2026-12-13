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
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return { __err: (r.exceptionDetails.exception?.description || r.exceptionDetails.text || '').slice(0, 200) };
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(5000);
const key = fs.readFileSync('C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt', 'utf8').trim();
await ev(`sessionStorage.setItem('evlab.key.gemini', ${JSON.stringify(key)}); 1`);
const models = await ev(`(async () => {
  const base = (SETTINGS.geminiEndpoint||'').replace(/\\/+$/,'');
  const r = await fetch(base + '/models?pageSize=200&key=' + encodeURIComponent(sessionStorage.getItem('evlab.key.gemini')));
  const d = await r.json();
  return (d.models || []).map(m => ({
    name: (m.name||'').replace('models/',''),
    methods: m.supportedGenerationMethods || [],
    input: m.inputTokenLimit || null
  }));
})()`);
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/gemini-raw/models.json', JSON.stringify(models, null, 1));
console.log('MODELS(' + (Array.isArray(models) ? models.length : 'err') + ')');
await ev(`sessionStorage.removeItem('evlab.key.gemini'); 1`);
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
