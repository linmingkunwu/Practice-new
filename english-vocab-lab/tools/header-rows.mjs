import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = +(process.env.CROP_PORT || 9730), PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const DIR = 'E:/Git/english-vocab-lab/audit/review';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* 用法: node tools/header-rows.mjs 246,247,...
   扫描 audit/review/pNNN.jpg 中浅蓝色词头条，输出每条色带的 y 相对位置与 x 范围 */
const pages = (process.argv[2] || '').split(',').filter(Boolean).map(Number);

async function SCAN(src) {
  const im = new Image();
  await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = 'file:///' + src.replace(/\\/g, '/'); });
  const cv = document.createElement('canvas');
  cv.width = im.width; cv.height = im.height;
  const ctx = cv.getContext('2d');
  ctx.drawImage(im, 0, 0);
  const d = ctx.getImageData(0, 0, im.width, im.height).data;
  const W = im.width, H = im.height;
  const rows = [];
  for (let y = 0; y < H; y++) {
    let cnt = 0;
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (b > 190 && b - r > 12 && g > r) cnt++;
    }
    rows.push(cnt > W / 8);
  }
  const bands = [];
  let s = -1;
  for (let y = 0; y <= H; y++) {
    if (y < H && rows[y]) { if (s < 0) s = y; }
    else if (s >= 0) { if (y - s > 6) bands.push([s / H, y / H]); s = -1; }
  }
  return { w: W, h: H, bands };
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
    const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' }); await sleep(2000);
    for (const p of pages) {
      const src = `${DIR}/p${p}.jpg`;
      if (!fs.existsSync(src)) { console.log(p, 'missing'); continue; }
      const r = await ev(`(${SCAN.toString()})(${JSON.stringify(src)})`);
      console.log(`P${p} ${r.w}x${r.h} bands=${r.bands.length}`);
      for (const [a, b] of r.bands) console.log(`  ${a.toFixed(4)} - ${b.toFixed(4)}  (h=${((b - a) * r.h).toFixed(0)}px)`);
    }
    process.exit(0);
  } finally { chrome.kill(); }
})();
