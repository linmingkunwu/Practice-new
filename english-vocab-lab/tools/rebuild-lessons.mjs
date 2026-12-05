import { spawn } from 'child_process';
import fs from 'fs';

/* 按目录页重建 4 Part / 36 Lesson，并按 PDF 页把 4,156 条词条绑到 Lesson。
 * 目录：印刷页 1=PDF 6（偏移 +5）。
 * 只改 lessonId/lessonTitle/partId/partTitle 与 book.toc，不动词条内容与 confirmed。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9554);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-lesson-rebuild-2026-12-05.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const STARTS = [1, 14, 28, 42, 57, 72, 87, 102, 118, 133, 147, 162, 178, 193, 208, 224, 238, 252, 265, 278, 292, 306, 319, 333, 347, 361, 374, 377, 380, 383, 386, 389, 392, 395, 398, 401];
const PARTS = [
  { id: 'P1', title: 'Part I 专四高频词汇', from: 1, to: 10 },
  { id: 'P2', title: 'Part II 专四常考词汇', from: 11, to: 20 },
  { id: 'P3', title: 'Part III 专四次常考词汇', from: 21, to: 26 },
  { id: 'P4', title: 'Part IV 专四认知词汇', from: 27, to: 36 }
];
const OFFSET = 5;

async function REBUILD(STARTS, PARTS, OFFSET) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const beforeToc = JSON.parse(JSON.stringify(B.toc || []));
  const all = await TB.entries(B.id, true);

  const lessons = STARTS.map((printed, i) => {
    const n = i + 1;
    const startPdf = printed + OFFSET;
    const endPdf = (i + 1 < STARTS.length ? STARTS[i + 1] + OFFSET : 409) - 1;
    const part = PARTS.find(p => n >= p.from && n <= p.to);
    return { id: 'L' + n, type: 'lesson', title: 'Lesson ' + n, startPage: startPdf, endPage: endPdf, printedStart: printed, printedEnd: printed + (endPdf - startPdf), partId: part.id };
  });
  const parts = PARTS.map(p => ({ id: p.id, type: 'part', title: p.title, startPage: lessons[p.from - 1].startPage, endPage: lessons[p.to - 1].endPage }));
  const toc = [...parts, ...lessons].sort((a, b) => (a.type === 'part' ? 0 : 1) - (b.type === 'part' ? 0 : 1) || (a.startPage - b.startPage));

  const findLesson = pageNo => lessons.find(l => pageNo >= l.startPage && pageNo <= l.endPage) || null;
  let changed = 0, unmatched = 0;
  for (const e of all) {
    const l = findLesson(e.pageNo);
    if (!l) { unmatched++; continue; }
    if (e.lessonId !== l.id || e.lessonTitle !== l.title) {
      e.lessonId = l.id; e.lessonTitle = l.title;
      e.partId = l.partId; e.partTitle = (parts.find(p => p.id === l.partId) || {}).title || '';
      e.updatedAt = Date.now(); changed++;
    }
  }
  await TB.saveEntries(all);
  B.toc = toc;
  await TB.saveBook(B);
  await TB.recount(B);

  const after = await TB.entries(B.id, true);
  const perLesson = lessons.map(l => ({ lesson: l.title, pages: l.startPage + '-' + l.endPage, entries: after.filter(e => e.lessonId === l.id).length }));
  const l1 = await TB.studyEntries(B.id, { lessonIds: ['L1'] });
  const l27 = await TB.studyEntries(B.id, { lessonIds: ['L27'] });
  return {
    changed, unmatched,
    toc: { before: beforeToc.length, after: toc.length, lessons: lessons.length, parts: parts.length },
    perLesson,
    scope: { L1: l1.length, L27: l27.length, all: (await TB.studyEntries(B.id)).length },
    sample: after.filter(e => [6, 379, 401].includes(e.pageNo)).slice(0, 6).map(e => ({ p: e.pageNo, w: e.word, lesson: e.lessonTitle, part: e.partTitle })),
    tocBeforeSample: beforeToc.slice(0, 3)
  };
}

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg = l.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || l.find(x => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
    const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr, timeout = 600000) => {
      const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4000);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }
    const out = await ev(`(${REBUILD.toString()})(${JSON.stringify(STARTS)}, ${JSON.stringify(PARTS)}, ${OFFSET})`, 900000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
