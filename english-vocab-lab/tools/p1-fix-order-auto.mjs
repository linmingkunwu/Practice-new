import { spawn } from 'child_process';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9683, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function FIX() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const out = [];
  /* 按原页顺序把本批补录的两条放回正确位序（order 为全局序号，用 0.5 插值） */
  const want = [
    { pageNo: 109, word: 'swing', after: 'depart' },
    { pageNo: 112, word: 'successive', after: 'succession' }
  ];
  for (const w of want) {
    const list = es.filter(e => e.pageNo === w.pageNo).sort((a, b) => a.order - b.order);
    const self = list.find(e => String(e.word).toLowerCase() === w.word);
    const anchor = list.find(e => String(e.word).toLowerCase() === w.after);
    if (!self || !anchor) { out.push({ ...w, skipped: 'not-found' }); continue; }
    const idx = list.indexOf(anchor);
    const next = list[idx + 1];
    const target = next ? (anchor.order + next.order) / 2 : anchor.order + 1;
    if (self.order === target) { out.push({ ...w, skipped: 'already' }); continue; }
    const before = self.order;
    self.order = target; self.updatedAt = Date.now();
    await DB.put('bookentries', self);
    out.push({ ...w, before, after: target });
  }
  await DB.put('meta', { id: 'onefix:order-' + Date.now().toString(36), at: Date.now(), by: 'assisted_vision', note: 'P109 swing / P112 successive 补录后按原页位序插值修正 order', out });
  TB.invalidate(B.id);
  const chk = (await TB.entries(B.id, true)).filter(e => e.pageNo === 109 || e.pageNo === 112).map(e => [e.pageNo, e.word, e.order]);
  return { out, chk };
}
(async () => {
  const c = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg = l.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || l.find(x => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
    const send = (me, pa = {}) => new Promise((r, j) => { const i = ++id; pend.set(i, { resolve: r, reject: j }); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
    const ev = async (x, t = 180000) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4500);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }
    console.log(JSON.stringify(await ev(`(${FIX.toString()})()`, 180000), null, 1));
    process.exit(0);
  } finally { c.kill(); }
})();
