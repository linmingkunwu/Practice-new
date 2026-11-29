// 真实探测：列出账号可用模型，并对候选模型做最小 generateContent 调用。
// 只记录真实 HTTP 状态与耗时，不产生任何模拟结果。
import fs from 'fs';
const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = 'E:/Git/english-vocab-lab/test-shots/gemini-raw';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const list = await (await fetch(BASE + '/json/list')).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const p = pend.get(m.id); pend.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id; pend.set(i, { resolve, reject });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const ev = async (expr, timeoutMs = 120000) => {
  const r = await send('Runtime.evaluate', {
    expression: expr, returnByValue: true, awaitPromise: true, userGesture: true, timeout: timeoutMs
  });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(4000);

const key = fs.readFileSync('C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt', 'utf8').trim();
await ev(`sessionStorage.setItem('evlab.key.gemini', ${JSON.stringify(key)}); SETTINGS.geminiModel`);
const endpoint = await ev(`SETTINGS.geminiEndpoint.replace(/\\/+$/, '')`);

const probe = await ev(`(async () => {
  const base = ${JSON.stringify(endpoint)};
  const key = sessionStorage.getItem('evlab.key.gemini');
  const out = { modelsErr: null, models: [], calls: [] };
  let models = [];
  try {
    const r = await fetch(base + '/models?key=' + encodeURIComponent(key) + '&pageSize=200', {
      headers: { 'x-goog-api-key': key }
    });
    if (!r.ok) { out.modelsErr = 'HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200); }
    else {
      const d = await r.json();
      models = (d.models || []).map(m => ({
        name: (m.name || '').replace('models/', ''),
        displayName: m.displayName || '',
        methods: m.supportedGenerationMethods || [],
        inputLimit: m.inputTokenLimit || null
      }));
      out.models = models;
    }
  } catch (e) { out.modelsErr = String(e.message || e); }
  const skip = /tts|live|audio|native|computer|transcribe|image|video|embedding|robotics|dialog|speech|music|deep-research/i;
  const candidates = models.filter(m =>
    /gemini/i.test(m.name) && !skip.test(m.name) &&
    (m.methods || []).includes('generateContent')
  ).map(m => m.name);
  // 优先探测常见的快速视觉模型，再补其余
  const envList = ${JSON.stringify(process.env.PROBE_MODELS || '')}.split(',').map(s => s.trim()).filter(Boolean);
  const prefer = envList.length ? envList : [
    'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-3.7-flash',
    'gemini-3.1-flash-lite', 'gemini-3.1-flash-lite-preview', 'gemini-3-flash-preview',
    'gemini-3.1-pro-preview', 'gemini-4-argon', 'gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-4-neon'
  ];
  const skipAlias = /-latest$|preview-tts|image|tts|robotics|computer|transcribe|omni/i;
  const ordered = envList.length
    ? envList.filter(n => !skipAlias.test(n))
    : prefer.filter(n => candidates.includes(n) && !skipAlias.test(n));
  const oneCall = async (m) => {
    const t0 = Date.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const r = await fetch(base + '/models/' + encodeURIComponent(m) + ':generateContent?key=' + encodeURIComponent(key), {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: OK' }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 16 } }),
        signal: ctrl.signal
      });
      const body = await r.text();
      let text = '';
      try { const d = JSON.parse(body); text = (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''); } catch (e) { }
      return { model: m, status: r.status, ok: r.ok, ms: Date.now() - t0,
        text: text.slice(0, 60), err: r.ok ? null : body.slice(0, 220) };
    } catch (e) {
      return { model: m, status: 0, ok: false, ms: Date.now() - t0, err: String(e.message || e).slice(0, 220) };
    } finally { clearTimeout(timer); }
  };
  for (const m of ordered) {
    let r = await oneCall(m);
    // 瞬时网络故障重试一次；503 属服务端高负载，不做无谓重试
    if (r.status === 0) { await new Promise(res => setTimeout(res, 1200)); r = await oneCall(m); }
    out.calls.push(r);
  }
  return out;
})()`, 400000);

fs.mkdirSync(OUT, { recursive: true });
if (probe.models.length) fs.writeFileSync(`${OUT}/models.json`, JSON.stringify(probe.models, null, 1));
fs.writeFileSync(`${OUT}/probe.json`, JSON.stringify({
  runAt: new Date().toISOString(), endpoint, currentModel: await ev(`SETTINGS.geminiModel`),
  modelsErr: probe.modelsErr, modelCount: probe.models.length,
  generateContentCount: probe.models.filter(m => (m.methods || []).includes('generateContent')).length,
  calls: probe.calls
}, null, 1));

console.log(`MODELS total=${probe.models.length} generateContent=${probe.models.filter(m => (m.methods || []).includes('generateContent')).length} err=${probe.modelsErr || 'none'}`);
for (const c of probe.calls) console.log(`  ${c.model}: HTTP ${c.status} ${c.ms}ms ok=${c.ok} ${c.ok ? 'text=' + c.text : 'err=' + c.err}`);
await ev(`sessionStorage.removeItem('evlab.key.gemini'); 1`);
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
