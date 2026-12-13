import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9688, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];

async function ADD(apply) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  if (es.some(e => e.pageNo === 93 && String(e.word || '').toLowerCase() === 'significant')) return { skipped: true };
  const tpl = es.find(e => e.pageNo === 93 && e.word === 'ornament');
  const p93 = es.filter(e => e.pageNo === 93).sort((a, b) => (a.order || 0) - (b.order || 0));
  const anchor = p93.findIndex(e => e.word === 'ornament');
  const newOrder = (p93[anchor].order || 0) + 1;
  if (!apply) return { dry: true, tpl: tpl && tpl.id, newOrder, page: 93, word: 'significant', wouldShift: p93.filter(e => (e.order || 0) >= newOrder).map(e => e.word) };
  /* 后面的条目顺移一位 */
  for (const e of p93) if ((e.order || 0) >= newOrder) { e.order = (e.order || 0) + 1; await DB.put('bookentries', e); }
  const now = Date.now();
  const e = {
    id: `${B.id}:e:93:9:${Math.random().toString(36).slice(2, 5)}`,
    bookId: B.id, pageNo: 93, printedPage: 88, level: B.level || '专四', order: newOrder,
    word: 'significant', phonetic: '/sɪgˈnɪfɪkənt/', pos: 'a.',
    meaning: '①相当数量的 ②意义重大的 ③意味深长的',
    definition: '①fairly large in amount or quantity 相当数量的 ②likely to have a major effect; important 意义重大的 ③意味深长的',
    column: 'right', originalOrder: 7,
    example: 'There is a significant increase of crime in that country. 那个国家的犯罪率显著增长。',
    exampleTranslation: '那个国家的犯罪率显著增长。',
    mnemonic: 'sign(记号)+i+fic(做)+ant→做出记号的→意义重大的',
    derivatives: 'significance n. 意义；重要性 // insignificant a. 无足轻重的', pageType: '', nullFields: [],
    partId: tpl.partId, partTitle: tpl.partTitle, lessonId: tpl.lessonId, lessonTitle: tpl.lessonTitle,
    confidence: 0.9, modelConfidence: 0.9, needsReview: false, confirmed: false,
    provenance: 'page_vision', sourceText: '', ai: false, userEdited: false, createdAt: now, updatedAt: now
  };
  const mw = await TB.mergeEntryToMaster(e, B);
  e.confirmed = true; e.confirmedAt = now; e.confirmedBy = 'assisted_vision';
  e.reviewStatus = 'verified'; e.verifiedBy = 'assisted_vision'; e.verifiedAt = now; e.checkedBy = 'assisted_vision'; e.checkedAt = now;
  e.reviewAction = 'verified'; e.reviewActionAt = now;
  e.schemaVersion = 2;
  e.review = { mode: 'page_vision', lastAction: 'page_verify', lastActionAt: now, pageVerifiedAt: now, pageVerifiedBy: 'assisted_vision', evidence: { pageNo: 93, image: 'audit/review/p093.jpg' }, reverifyRequired: false };
  const ev = '原图 P93 逐条对照（抽取遗漏，补录）';
  e.contentCompleteness = { word: { state: 'complete', by: 'assisted_vision', at: now, evidence: ev }, phonetic: { state: 'complete', by: 'assisted_vision', at: now, evidence: ev }, pos: { state: 'complete', by: 'assisted_vision', at: now, evidence: ev }, meaning: { state: 'complete', by: 'assisted_vision', at: now, evidence: ev } };
  await DB.put('bookentries', e);
  B.stats = B.stats || {}; B.stats.entries = (B.stats.entries || 0) + 1; B.stats.confirmed = (B.stats.confirmed || 0) + 1;
  await TB.saveBook(B);
  await DB.put('meta', { id: 'addentry:' + now.toString(36), at: now, by: 'assisted_vision', note: 'P93 抽取遗漏，对照原图补录 significant', entry: e, master: mw && mw.id });
  TB.invalidate(B.id);
  return { added: true, id: e.id, word: e.word, master: mw && mw.id, order: e.order, stats: { entries: B.stats.entries, confirmed: B.stats.confirmed } };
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
    const out = await ev(`(${ADD.toString()})(${MODE === 'apply'})`, 180000);
    fs.writeFileSync('E:/Git/english-vocab-lab/p1/p1-add-significant-' + MODE + '.json', JSON.stringify(out, null, 1));
    console.log(JSON.stringify(out, null, 1)); process.exit(0);
  } finally { c.kill(); }
})();
