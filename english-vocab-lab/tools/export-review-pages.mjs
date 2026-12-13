import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9650, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUTDIR = 'E:/Git/english-vocab-lab/audit/review';
const PAGES = JSON.parse(process.argv[2] || '[]');
const SCALE = +(process.argv[3] || 2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (!fs.existsSync(OUTDIR)) fs.mkdirSync(OUTDIR, { recursive: true });

async function EXPORT(pages) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const ps = await TB.pages(B.id, true);
  const out = [];
  for (const pn of pages) {
    const p = ps.find(x => x.pageNo === pn);
    if (!p) { out.push({ pageNo: pn, error: 'no page' }); continue; }
    const url = await TB.pageImage(p.id);
    if (!url) { out.push({ pageNo: pn, error: 'no image' }); continue; }
    const im = new Image();
    await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = url; });
    const cv = document.createElement('canvas');
    cv.width = Math.round(im.width * 2); cv.height = Math.round(im.height * 2);
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(im, 0, 0, cv.width, cv.height);
    out.push({ pageNo: pn, w: cv.width, h: cv.height, data: cv.toDataURL('image/jpeg', 0.92) });
  }
  return out;
}

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg = l.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || l.find(x => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
    const send = (me, pa = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
    const ev = async (x, t = 600000) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4500);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }
    const out = await ev(`(${EXPORT.toString()})(${JSON.stringify(PAGES)})`, 600000);
    for (const r of out) {
      if (r.data) {
        fs.writeFileSync(`${OUTDIR}/p${String(r.pageNo).padStart(3, '0')}.jpg`, Buffer.from(r.data.split(',')[1], 'base64'));
        console.log('saved', r.pageNo, `${r.w}x${r.h}`);
      } else console.log('fail', r.pageNo, r.error);
    }
    process.exit(0);
  } finally { chrome.kill(); }
})();
