/* 裁剪已导出原图，便于逐栏细读
   用法：node tools/crop-page.mjs p086 0,0,0.5,0.5 out.jpg [scale]
   坐标为原图比例 (x0,y0,x1,y1)，scale 默认 2（相对裁剪区） */
import fs from 'fs';
const [pgArg, boxArg, outArg, scaleArg] = process.argv.slice(2);
const SRC = `E:/Git/english-vocab-lab/audit/review/${pgArg}.jpg`;
const OUT = outArg || `E:/Git/english-vocab-lab/audit/review/${pgArg}-crop.jpg`;
const [x0, y0, x1, y1] = boxArg.split(',').map(Number);
const SCALE = +(scaleArg || 2);
const data = fs.readFileSync(SRC).toString('base64');
const html = `<html><body style="margin:0"><img id="i" src="data:image/jpeg;base64,${data}"><script>
window.done=new Promise(res=>{const im=document.getElementById('i');const go=()=>{
const sx=im.naturalWidth*${x0},sy=im.naturalHeight*${y0};
const sw=im.naturalWidth*(${x1}-${x0}),sh=im.naturalHeight*(${y1}-${y0});
const cv=document.createElement('canvas');cv.width=Math.round(sw*${SCALE});cv.height=Math.round(sh*${SCALE});
const c=cv.getContext('2d');c.imageSmoothingQuality='high';c.drawImage(im,sx,sy,sw,sh,0,0,cv.width,cv.height);
res(cv.toDataURL('image/jpeg',0.94));};
if(im.complete)go();else im.onload=go;});
</script></body></html>`;
const tmp = 'E:/Git/english-vocab-lab/audit/review/_crop.html';
fs.writeFileSync(tmp, html);
const { spawn } = await import('child_process');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9701 + Math.floor(Math.random() * 90);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const c = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, '--user-data-dir=E:/Git/english-vocab-lab/p-crop', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', 'file:///' + tmp], { stdio: 'ignore' });
try {
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
  const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const pg = l.find(x => x.type === 'page') || l[0];
  const ws = new WebSocket(pg.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
  const send = (me, pa = {}) => new Promise((r, j) => { const i = ++id; pend.set(i, { resolve: r, reject: j }); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
  await send('Runtime.enable'); await sleep(1200);
  const d = await ev('window.done');
  fs.writeFileSync(OUT, Buffer.from(d.split(',')[1], 'base64'));
  console.log('saved', OUT);
  process.exit(0);
} finally { c.kill(); }
