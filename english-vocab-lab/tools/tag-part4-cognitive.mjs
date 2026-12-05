import { spawn } from 'child_process';
import fs from 'fs';

/* 把 Part IV（Lesson 27–36，专四认知词汇）整段归入 cognitive 层：
 * - 词条 vocabularyLayer='cognitive'
 * - 主档词：只有本书来源全部来自这些词条时，才标 cognitive（与其他课共用的词不降级）
 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9556);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-part4-cognitive-2026-12-05.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function TAG() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const all = await TB.entries(B.id, true);
  const isP4 = e => /^L(2[7-9]|3[0-6])$/.test(e.lessonId || '');
  const targets = all.filter(isP4);
  const before = {
    core: all.filter(e => e.vocabularyLayer !== 'cognitive').length,
    cognitive: all.filter(e => e.vocabularyLayer === 'cognitive').length,
    studyCore: (await TB.studyEntries(B.id)).length,
    studyCog: (await TB.studyEntries(B.id, { includeCognitive: true })).length
  };

  const now = Date.now();
  targets.forEach(e => {
    e.vocabularyLayer = 'cognitive';
    e.cognitiveSource = 'Part IV 专四认知词汇';
    e.updatedAt = now;
  });
  await TB.saveEntries(targets);

  const ids = new Set(targets.map(e => e.id));
  const words = STATE.words || [];
  let taggedWords = 0, shared = 0;
  for (const e of targets) {
    const w = words.find(x => x.id === e.masterWordId); if (!w) continue;
    const srcs = (w.sources || []).filter(s => s.bookId === B.id);
    if (!srcs.length) continue;
    if (srcs.every(s => ids.has(s.entryId))) {
      if (w.vocabularyLayer !== 'cognitive') {
        w.vocabularyLayer = 'cognitive';
        w.category = Array.from(new Set([...(w.category || []), '教材：HY新版专四词汇8000·认知词表']));
        w.tags = Array.from(new Set([...(w.tags || []), '认知词表']));
        await DB.put('words', w);
        taggedWords++;
      }
    } else shared++;
  }

  await TB.recount(B);
  const afterAll = await TB.entries(B.id, true);
  const after = {
    core: afterAll.filter(e => e.vocabularyLayer !== 'cognitive').length,
    cognitive: afterAll.filter(e => e.vocabularyLayer === 'cognitive').length,
    studyCore: (await TB.studyEntries(B.id)).length,
    studyCog: (await TB.studyEntries(B.id, { includeCognitive: true })).length,
    cognitiveWords: (STATE.words || []).filter(w => w.vocabularyLayer === 'cognitive').length
  };
  return {
    targets: targets.length,
    lessons: [...new Set(targets.map(e => e.lessonId))].sort(),
    before, after, taggedWords, sharedWords: shared,
    sample: targets.slice(0, 5).map(e => ({ p: e.pageNo, w: e.word, l: e.lessonTitle, layer: e.vocabularyLayer }))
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
    const out = await ev(`(${TAG.toString()})()`, 600000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
