import { spawn } from 'child_process';

/* 只列出当前 Key 可用的 Gemini 模型（不打印 Key）。
 * Key 从本机文件读入浏览器内存，再调 models 接口。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9494;
const PROFILE = 'E:/Git/english-vocab-lab/p-gm-models';
const APP_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const KEY_FILE = 'C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const c = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP_URL], { stdio: 'ignore' });

(async () => {
  let ready = false;
  for (let i = 0; i < 90; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { ready = true; break; } } catch (e) { }
    await sleep(250);
  }
  if (!ready) { console.error('CDP not ready'); c.kill(); process.exit(1); }
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((x) => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id; pend.set(i, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Page.navigate', { url: APP_URL });
  await sleep(3500);

  const out = await ev(`(async()=>{
    const kt=await (await fetch('file:///'+encodeURI(${JSON.stringify(KEY_FILE)}))).text();
    const m=kt.match(/[A-Za-z0-9._-]{30,}/); if(!m) return {error:'no key in file'};
    const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',{headers:{'x-goog-api-key':m[0]}});
    const j=await r.json();
    if(!r.ok) return {http:r.status, error:(j.error&&j.error.message)||''};
    const all=(j.models||[]).map(x=>({id:(x.name||'').replace('models/',''), methods:x.supportedGenerationMethods||[], display:x.displayName||''}));
    return {http:r.status, total:all.length,
      gen:all.filter(x=>x.methods.includes('generateContent')).map(x=>x.id),
      embed:all.filter(x=>!x.methods.includes('generateContent')).map(x=>x.id)};
  })()`);
  console.log(JSON.stringify(out, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  c.kill();
  process.exit(0);
})();
