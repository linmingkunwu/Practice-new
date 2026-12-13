import { spawn } from 'child_process';
import fs from 'fs';

/* 整本导入正式词库（用户明确要求）：
 * - 所有 4,156 条走 p1BulkImport：confirmed=true，但 reviewStatus 保持 not_reviewed
 * - 记录批次号，可整批回滚
 * - 导入前后字段哈希比对，确保只加状态、不改内容
 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9529);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-import-all-2026-11-26.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function IMPORT_ALL() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const all = await TB.entries(B.id, true);
  const hash = list => { let h = 2166136261; list.slice().sort((a, b) => a.id.localeCompare(b.id)).forEach(e => { const s = [e.id, e.word, e.phonetic, e.pos, e.meaning, e.definition, e.example].join('\u0001'); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } }); return (h >>> 0).toString(16); };

  const before = {
    at: new Date().toISOString(),
    entries: all.length,
    confirmed: all.filter(e => e.confirmed).length,
    withMaster: all.filter(e => e.masterWordId).length,
    words: (STATE.words || []).length,
    textbookWords: (STATE.words || []).filter(w => w.origin === 'textbook').length,
    studyEntries: (await TB.studyEntries(B.id)).length,
    hash: hash(all)
  };

  const t0 = Date.now();
  const log = await p1BulkImport(B, all, { note: '用户要求：整本导入词库（未逐条核对）' });
  const elapsedMs = Date.now() - t0;

  const afterAll = await TB.entries(B.id, true);
  const study = await TB.studyEntries(B.id);
  const words = STATE.words || [];
  const textbook = words.filter(w => w.origin === 'textbook');
  const multi = words.filter(w => w.origin === 'textbook' && (w.sources || []).filter(s => s.bookId === B.id).length > 1);
  const after = {
    at: new Date().toISOString(),
    entries: afterAll.length,
    confirmed: afterAll.filter(e => e.confirmed).length,
    withMaster: afterAll.filter(e => e.masterWordId).length,
    words: words.length,
    textbookWords: textbook.length,
    studyEntries: study.length,
    uniqueStudyWords: new Set(study.map(e => e.masterWordId)).size,
    multiSourceWords: multi.length,
    topMulti: multi.slice(0, 8).map(w => ({ word: w.word, sources: (w.sources || []).filter(s => s.bookId === B.id).length })),
    notReviewed: afterAll.filter(e => (e.reviewStatus || 'not_reviewed') === 'not_reviewed').length,
    bulkFlagged: afterAll.filter(e => e.bulkImport).length,
    hash: hash(afterAll)
  };

  const checks = [
    { name: '词条数仍为 4,156', ok: after.entries === before.entries && after.entries === 4156 },
    { name: '全部 confirmed=true', ok: after.confirmed === 4156 },
    { name: '全部有主档关联', ok: after.withMaster === 4156 },
    { name: '教材主档词新增（>3000）', ok: after.textbookWords > 3000 },
    { name: '批量导入标记 = 4,156', ok: after.bulkFlagged === 4156 },
    { name: 'reviewStatus 仍为 not_reviewed（未伪装成已核对）', ok: after.notReviewed === 4156 },
    { name: '字段哈希未变', ok: after.hash === before.hash },
    { name: '可学习词条 = 唯一教材词数', ok: after.studyEntries === after.uniqueStudyWords }
  ];

  return { batchId: log.batchId, elapsedMs, before, after, checks, sample: afterAll.filter(e => [6, 209, 395].includes(e.pageNo)).slice(0, 6).map(e => ({ p: e.pageNo, w: e.word, confirmed: e.confirmed, master: !!e.masterWordId, status: e.reviewStatus })) };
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
    const ev = async (expr, timeout = 1800000) => {
      const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4000);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }
    const out = await ev(`(${IMPORT_ALL.toString()})()`, 1800000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), profile: PROFILE, ...out }, null, 1));
    const pass = out.checks.filter(c => c.ok).length;
    console.log(`\nSUMMARY ${pass}/${out.checks.length} elapsed ${(out.elapsedMs / 1000).toFixed(1)}s`);
    try { await send('Browser.close'); } catch (e) { }
    process.exit(pass === out.checks.length ? 0 : 1);
  } finally { chrome.kill(); }
})();
