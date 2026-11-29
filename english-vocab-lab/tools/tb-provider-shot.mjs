import { spawn } from 'child_process';
import fs from 'fs';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9493;
const PROFILE = 'E:/Git/english-vocab-lab/p-clean-final6';
const APP_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/test-shots/sf';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const c = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--window-size=1400,1100', '--force-device-scale-factor=1',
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
  await send('Page.enable');
  await send('Page.navigate', { url: APP_URL });
  await sleep(3800);

  const info = await ev(`(async()=>{
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
    if(!b) return {error:'no book'};
    location.hash='#/textbooks/'+b.id+'?tab=pages';
    await sleep(1600);
    const sel=document.getElementById('tb-provider');
    if(sel){ sel.value='siliconflow'; sel.dispatchEvent(new Event('change',{bubbles:true})); }
    await sleep(300);
    const card=sel?sel.closest('.card'):null;
    if(!card) return {error:'no card'};
    card.scrollIntoView({block:'center'});
    await sleep(400);
    const r=card.getBoundingClientRect();
    return {book:b.title, options:sel?[...sel.options].map(o=>o.textContent):[], value:sel.value,
      box:{x:r.x+window.scrollX,y:r.y+window.scrollY,width:r.width,height:r.height}};
  })()`);
  if (info.error) { console.error(info); c.kill(); process.exit(1); }

  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...info.box, scale: 1 }, captureBeyondViewport: true });
  fs.mkdirSync(DIR, { recursive: true });
  const file = `${DIR}/textbook-provider.png`;
  fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
  console.log(JSON.stringify({ ok: true, file, book: info.book, options: info.options, value: info.value }, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  c.kill();
  process.exit(0);
})();
