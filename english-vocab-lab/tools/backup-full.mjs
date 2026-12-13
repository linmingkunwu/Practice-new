import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/* P0 备份抽取（只读）。全程分块，避免一次返回整本导致 CDP 卡死。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9520);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const STAMP = process.env.STAMP || new Date().toISOString().slice(0, 10);
const OUT = `E:/Git/english-vocab-lab/backup/${STAMP}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha256 = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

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

  /* 单次调用 90 秒超时，防止再被卡死 */
  const ev = async (expr, timeout = 90000) => {
    const r = await Promise.race([
      send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('evaluate timeout: ' + expr.slice(0, 60))), timeout))
    ]);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Page.navigate', { url: APP });
  await sleep(4000);
  for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }

  fs.mkdirSync(`${OUT}/pages`, { recursive: true });
  fs.mkdirSync(`${OUT}/audit`, { recursive: true });

  const BOOK = `STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0]`;
  const meta = await ev(`(async()=>{
    const b=${BOOK}; const ps=await TB.pages(b.id,true); const es=await TB.entries(b.id,true);
    return {book:{...b,pages:undefined}, settings:{...SETTINGS}, fileCount:(b.files||[]).length,
      pageCount:ps.length, entryCount:es.length, words:(STATE.words||[]).length,
      pageFields:Object.keys(ps[0]||{}), entryFields:Object.keys(es[0]||{})};
  })()`, 60000);
  console.log('meta', JSON.stringify({ pages: meta.pageCount, entries: meta.entryCount, words: meta.words }));

  const pages = [];
  for (let i = 0; i < meta.pageCount; i += 40) {
    const part = await ev(`(async()=>{
      const b=${BOOK}; const ps=await TB.pages(b.id,true);
      return ps.slice(${i},${i + 40}).map(p=>{const {ocrRaw,...rest}=p;return {...rest,ocrRawLen:(ocrRaw||'').length};});
    })()`);
    pages.push(...part);
    process.stdout.write(`pages ${pages.length}/${meta.pageCount}\r`);
  }
  console.log('');

  const entries = [];
  for (let i = 0; i < meta.entryCount; i += 300) {
    const part = await ev(`(async()=>{const b=${BOOK};const es=await TB.entries(b.id,true);return es.slice(${i},${i + 300});})()`);
    entries.push(...part);
    process.stdout.write(`entries ${entries.length}/${meta.entryCount}\r`);
  }
  console.log('');

  const raws = {};
  const pageNos = pages.map(p => p.pageNo).sort((a, b) => a - b);
  for (let i = 0; i < pageNos.length; i += 10) {
    const chunk = pageNos.slice(i, i + 10);
    const map = await ev(`(async()=>{const b=${BOOK};const ps=await TB.pages(b.id,true);const o={};
      ${JSON.stringify(chunk)}.forEach(n=>{const p=ps.find(x=>x.pageNo===n);o[n]=p?(p.ocrRaw||''):'';});return o;})()`, 60000);
    Object.assign(raws, map);
    process.stdout.write(`raw ${Math.min(i + 10, pageNos.length)}/${pageNos.length}\r`);
  }
  console.log('');

  /* 先写 data.json（图像后补，不影响数据完整性） */
  const data = { schema: { app: 'English Vocabulary Lab', backupVersion: 1, exportedAt: new Date().toISOString(), counts: { pages: meta.pageCount, entries: meta.entryCount, words: meta.words }, pageFields: meta.pageFields, entryFields: meta.entryFields }, book: meta.book, settings: meta.settings, files: meta.book.files || [], pages: pages.map(p => ({ ...p, ocrRaw: raws[p.pageNo] || '' })), entries, words: [] };
  fs.writeFileSync(`${OUT}/data.json`, JSON.stringify(data));
  console.log('data.json', (fs.statSync(`${OUT}/data.json`).size / 1048576).toFixed(1) + 'MB');

  const csvCell = v => { const s = String(v == null ? '' : v).replace(/\r?\n/g, ' '); return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csvHead = ['page', 'printedPage', 'order', 'word', 'phonetic', 'pos', 'meaning', 'definition', 'example', 'confirmed', 'reviewAction', 'provenance', 'confidence', 'model', 'pageType', 'ocrMethod'];
  const pageMap = new Map(data.pages.map(p => [p.pageNo, p]));
  const lines = [csvHead.join(',')].concat(data.entries.map(e => {
    const p = pageMap.get(e.pageNo) || {};
    const model = (p.siliconflowMeta && p.siliconflowMeta.model) || (p.geminiMeta && p.geminiMeta.model) || p.ocrMethod || '';
    return [e.pageNo, p.printedPage || '', e.order, e.word, e.phonetic, e.pos, e.meaning, e.definition, e.example, e.confirmed ? 1 : 0, e.reviewAction || '', e.provenance || '', e.confidence, model, p.pageType || '', p.ocrMethod || ''].map(csvCell).join(',');
  }));
  fs.writeFileSync(`${OUT}/entries.csv`, '\ufeff' + lines.join('\n'), 'utf8');
  console.log('entries.csv rows', data.entries.length);

  /* 页面图像：每批 4 页 */
  let imgCount = 0;
  for (let i = 0; i < pageNos.length; i += 4) {
    const chunk = pageNos.slice(i, i + 4);
    let imgs = {};
    try {
      imgs = await ev(`(async()=>{const b=${BOOK};const ps=await TB.pages(b.id,true);const o={};
        for(const n of ${JSON.stringify(chunk)}){const p=ps.find(x=>x.pageNo===n);o[n]=p?await TB.pageImage(p.id):'';}
        return o;})()`, 120000);
    } catch (e) { console.log('img batch skip', chunk[0], e.message); }
    for (const [n, url] of Object.entries(imgs)) {
      if (!url || !url.startsWith('data:')) continue;
      fs.writeFileSync(`${OUT}/pages/p${String(n).padStart(3, '0')}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
      imgCount++;
    }
    process.stdout.write(`img ${Math.min(i + 4, pageNos.length)}/${pageNos.length}\r`);
  }
  console.log('');

  const auditDir = 'E:/Git/english-vocab-lab/audit';
  if (fs.existsSync(auditDir)) for (const f of fs.readdirSync(auditDir)) {
    const src = path.join(auditDir, f);
    if (fs.statSync(src).isFile()) fs.copyFileSync(src, `${OUT}/audit/${f}`);
  }

  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]);
  const files = walk(OUT).filter(f => !f.endsWith('manifest.json')).map(f => ({ path: path.relative(OUT, f).replace(/\\/g, '/'), bytes: fs.statSync(f).size, sha256: sha256(f) }));
  const manifest = { at: new Date().toISOString(), root: OUT, counts: { pages: data.pages.length, entries: data.entries.length, images: imgCount, repairs: data.entries.filter(e => e.originalFields && e.originalFields.definition).length, confirmed: data.entries.filter(e => e.confirmed).length }, files };
  fs.writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 1));

  console.log(JSON.stringify({ ok: true, pages: data.pages.length, entries: data.entries.length, images: imgCount, files: files.length, totalMB: +(files.reduce((n, f) => n + f.bytes, 0) / 1048576).toFixed(1) }));
  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(0);
})().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
