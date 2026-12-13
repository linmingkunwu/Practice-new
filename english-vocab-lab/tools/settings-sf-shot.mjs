import { spawn } from 'child_process';
import fs from 'fs';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9486;
const PROFILE = 'E:/Git/english-vocab-lab/p-settings-shot';
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/test-shots/sf';

const c = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--window-size=1280,1000', '--force-device-scale-factor=1',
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
  await send('Page.navigate', { url: URL });
  await sleep(3600);

  await ev(`(async()=>{
    location.hash='#/settings';
    await new Promise(r=>setTimeout(r,1100));
    const sel=document.getElementById('set-ocr-provider');
    if(sel){ sel.value='siliconflow'; sel.dispatchEvent(new Event('change',{bubbles:true})); }
    return true;
  })()`);

  /* clip 使用页面绝对坐标：getBoundingClientRect + scroll 偏移 */
  const rect = async (title) => ev(`(()=>{
    const card=[...document.querySelectorAll('.card')].find(c=>c.querySelector('h3') && c.querySelector('h3').textContent.trim()===${JSON.stringify(title)});
    if(!card) return null;
    const r=card.getBoundingClientRect();
    return {x:r.x+window.scrollX, y:r.y+window.scrollY, width:r.width, height:r.height};
  })()`);

  const files = [];
  for (const [title, name] of [['OCR 服务', 'settings-siliconflow.png'], ['当前配置状态', 'settings-sf-key-row.png']]) {
    const box = await rect(title);
    if (!box) { console.error('missing card:', title); continue; }
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 }, captureBeyondViewport: true });
    fs.mkdirSync(DIR, { recursive: true });
    const f = `${DIR}/${name}`;
    fs.writeFileSync(f, Buffer.from(shot.data, 'base64'));
    files.push({ title, file: f, box });
  }
  console.log(JSON.stringify({ ok: files.length === 2, files }, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  c.kill();
  process.exit(0);
})();
