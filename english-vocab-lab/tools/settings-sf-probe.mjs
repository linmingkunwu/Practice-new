import { spawn } from 'child_process';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9485;
const PROFILE = 'E:/Git/english-vocab-lab/p-settings-sf2';
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';

const c = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', URL], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  let id = 0; const pend = new Map(); const errs = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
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
  await send('Page.navigate', { url: URL });
  await sleep(3500);

  const out = await ev(`(async()=>{
    location.hash='#/settings';
    await new Promise(r=>setTimeout(r,1000));
    const sel=document.getElementById('set-ocr-provider');
    const opts=sel?[...sel.options].map(x=>[x.value,x.textContent]):[];
    sel.value='siliconflow';
    document.getElementById('ocr-settings-save').click();
    await new Promise(r=>setTimeout(r,700));
    const st=JSON.parse(localStorage.getItem('evlab.settings.v1')||'{}');
    const q=(s)=>document.querySelector(s);
    return {
      opts, saved:st.ocrProvider, live:SETTINGS.ocrProvider,
      badge:q('.card-h .badge')?q('.card-h .badge').textContent:'',
      usage:q('#ocr-usage-requests')?q('#ocr-usage-requests').textContent:'',
      tokens:q('#ocr-usage-tokens')?q('#ocr-usage-tokens').textContent:'',
      breakdown:q('#ocr-usage-breakdown')?q('#ocr-usage-breakdown').textContent:'',
      hasSfKeyRow:[...document.querySelectorAll('.row')].some(r=>r.textContent.includes('硅基流动 API Key'))
    };
  })()`);
  console.log(JSON.stringify(out, null, 1));
  console.log('ERRORS', JSON.stringify(errs.slice(0, 3)));
  try { await send('Browser.close'); } catch (e) { }
  c.kill();
  process.exit(0);
})();
