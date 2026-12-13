import { spawn } from 'child_process';
import fs from 'fs';

/* 导出指定页的原始图像，供视觉核对。只读。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9519);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUTDIR = 'E:/Git/english-vocab-lab/audit/pages';
const PAGES = (process.env.PAGES || '88,135,194,209,308,363,6,24,50,384,401,409,413,414,17').split(',').map(Number).filter(Boolean);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });

(async () => {
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || list.find(x => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };

  await send('Runtime.enable');
  await send('Page.navigate', { url: APP });
  await sleep(4000);
  for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }

  fs.mkdirSync(OUTDIR, { recursive: true });
  const done = [];
  for (const n of PAGES) {
    const dataUrl = await ev(`(async()=>{
      const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
      const ps=await TB.pages(b.id,true); const p=ps.find(x=>x.pageNo===${n});
      return p ? await TB.pageImage(p.id) : '';
    })()`);
    if (!dataUrl) { console.log('MISS', n); continue; }
    const b64 = dataUrl.split(',')[1];
    const file = `${OUTDIR}/p${String(n).padStart(3, '0')}.jpg`;
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    done.push({ n, file, kb: Math.round(fs.statSync(file).size / 1024) });
    console.log('saved', n, done[done.length - 1].kb + 'KB');
  }
  fs.writeFileSync(`${OUTDIR}/index.json`, JSON.stringify(done, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(0);
})().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
