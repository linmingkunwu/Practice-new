import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = +(process.env.CROP_PORT || 9710), PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/audit/review';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* 用法: node tools/crop-multi.mjs <spec.json>
   spec: [{page,x0,y0,x1,y1,zoom,name}]  坐标为 0~1 相对比例，输出 audit/review/<name>.jpg */
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

async function CROP(a) {
  const im = new Image();
  await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = 'file:///' + a.src.replace(/\\/g, '/'); });
  const sx = Math.round(im.width * a.x0), sy = Math.round(im.height * a.y0);
  const sw = Math.round(im.width * (a.x1 - a.x0)), sh = Math.round(im.height * (a.y1 - a.y0));
  const cv = document.createElement('canvas');
  cv.width = Math.round(sw * a.z); cv.height = Math.round(sh * a.z);
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(im, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  return { w: cv.width, h: cv.height, data: cv.toDataURL('image/jpeg', 0.95) };
}

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg = l.find(x => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
    const send = (me, pa = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
    const ev = async (x, t = 600000) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(2500);
    for (const a of spec) {
      const src = `${DIR}/p${a.page}.jpg`;
      if (!fs.existsSync(src)) { console.log('missing', src); continue; }
      const out = await ev(`(${CROP.toString()})(${JSON.stringify({ src, x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1, z: a.zoom || 2 })})`, 120000);
      const buf = Buffer.from(String(out.data).split(',')[1], 'base64');
      const name = a.name || `p${a.page}-crop`;
      fs.writeFileSync(`${DIR}/${name}.jpg`, buf);
      console.log('saved', name, out.w + 'x' + out.h);
    }
    process.exit(0);
  } finally { chrome.kill(); }
})();
