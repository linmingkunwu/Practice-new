import { spawn } from 'child_process';
import fs from 'fs';

/* P6 五条试点：核对 → 确认 → 撤销。写入正式库，但每一步都有日志，最后完全回滚。
 * 运行前已有 P0 备份；脚本内置前后哈希比对，任何不一致都会报错。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9527);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-pilot-p6-2026-11-26.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function PILOT() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const steps = [];
  const get = async () => (await TB.entries(B.id, true)).filter(e => e.pageNo === 6).sort((a, b) => a.order - b.order);
  const core = e => ({ id: e.id, word: e.word, phonetic: e.phonetic, pos: e.pos, meaning: e.meaning, definition: e.definition, confirmed: e.confirmed, masterWordId: e.masterWordId || '', reviewStatus: e.reviewStatus || null });
  const hash = list => { let h = 2166136261; list.forEach(e => { const s = [e.id, e.word, e.phonetic, e.pos, e.meaning, e.definition].join('\u0001'); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } }); return (h >>> 0).toString(16); };

  let list = await get();
  const before = {
    at: new Date().toISOString(),
    words: (STATE.words || []).length,
    textbookWords: (STATE.words || []).filter(w => w.origin === 'textbook').length,
    confirmed: list.filter(e => e.confirmed).length,
    withMaster: list.filter(e => e.masterWordId).length,
    hash: hash(list),
    entries: list.map(core)
  };

  /* 1. 核对前：准入应全部拦截 */
  const gateBefore = list.map(e => ({ word: e.word, gate: TB.admissionCheck(e, B) }));
  steps.push({ step: '0. 核对前准入', at: new Date().toISOString(), gate: gateBefore.map(x => ({ word: x.word, ok: x.gate.ok, codes: x.gate.reasons.map(r => r.code) })) });

  /* 2. 标记已核对 */
  const verifyLogs = [];
  for (const e of list) {
    const r = await tbMarkEntryVerified(B, e, { note: 'P6 试点：人工核对' });
    verifyLogs.push(r.log.actionId);
  }
  let afterVerify = await get();
  const gateAfter = afterVerify.map(e => ({ word: e.word, gate: TB.admissionCheck(e, B) }));
  steps.push({
    step: '1. 标记已核对', at: new Date().toISOString(),
    entries: afterVerify.map(e => ({ word: e.word, reviewStatus: e.reviewStatus, completeness: e.contentCompleteness, confirmed: e.confirmed })),
    gate: gateAfter.map(x => ({ word: x.word, ok: x.gate.ok, codes: x.gate.reasons.map(r => r.code) })),
    logs: verifyLogs
  });

  /* 3. 确认入库 */
  const confirmLogs = [];
  for (const e of afterVerify) {
    const r = await tbConfirmEntry(B, e, { note: 'P6 试点：用户确认入库' });
    confirmLogs.push(r.log.actionId);
  }
  let afterConfirm = await get();
  const wordsAfterConfirm = (STATE.words || []).length;
  const textbookWordsAfterConfirm = (STATE.words || []).filter(w => w.origin === 'textbook').length;
  const study = await TB.studyEntries(B.id);
  steps.push({
    step: '2. 确认入库', at: new Date().toISOString(),
    entries: afterConfirm.map(e => ({ word: e.word, confirmed: e.confirmed, masterWordId: e.masterWordId || '' })),
    library: { words: wordsAfterConfirm, textbookWords: textbookWordsAfterConfirm },
    studyEntries: study.length,
    logs: confirmLogs
  });

  /* 4. 撤销确认（倒序） */
  for (const id of [...confirmLogs].reverse()) await tbReviewActionUndo(id);
  let afterUndoConfirm = await get();
  steps.push({
    step: '3. 撤销确认', at: new Date().toISOString(),
    entries: afterUndoConfirm.map(e => ({ word: e.word, confirmed: e.confirmed, masterWordId: e.masterWordId || '', reviewStatus: e.reviewStatus })),
    library: { words: (STATE.words || []).length, textbookWords: (STATE.words || []).filter(w => w.origin === 'textbook').length },
    studyEntries: (await TB.studyEntries(B.id)).length
  });

  /* 5. 撤销核对（倒序） */
  for (const id of [...verifyLogs].reverse()) await tbReviewActionUndo(id);
  let finalList = await get();
  const after = {
    at: new Date().toISOString(),
    words: (STATE.words || []).length,
    textbookWords: (STATE.words || []).filter(w => w.origin === 'textbook').length,
    confirmed: finalList.filter(e => e.confirmed).length,
    withMaster: finalList.filter(e => e.masterWordId).length,
    hash: hash(finalList),
    entries: finalList.map(core)
  };
  steps.push({ step: '4. 撤销核对（回到原状）', at: after.at, entries: after.entries.map(e => ({ word: e.word, confirmed: e.confirmed, masterWordId: e.masterWordId, reviewStatus: e.reviewStatus })), library: { words: after.words, textbookWords: after.textbookWords } });

  const checks = [
    { name: '核对前 5 条全部被拦截（not_verified）', ok: gateBefore.every(x => !x.gate.ok && x.gate.reasons.some(r => r.code === 'not_verified')) },
    { name: '核对后 5 条准入全部通过', ok: gateAfter.every(x => x.gate.ok) },
    { name: '确认后 5 条 confirmed=true 且有主档', ok: afterConfirm.every(e => e.confirmed && e.masterWordId) },
    { name: '确认后主档新增 5 个教材词', ok: wordsAfterConfirm === before.words + 5 && textbookWordsAfterConfirm === 5 },
    { name: '撤销确认后 confirmed 全部为 false', ok: afterUndoConfirm.every(e => !e.confirmed) },
    { name: '撤销核对后恢复未核对状态', ok: finalList.every(e => !e.reviewStatus) },
    { name: '最终词库回到 36 条、教材词 0 条', ok: after.words === before.words && after.textbookWords === 0 },
    { name: '5 条原始字段与试点前一致', ok: JSON.stringify(after.entries.map(e => [e.word, e.phonetic, e.pos, e.meaning, e.definition])) === JSON.stringify(before.entries.map(e => [e.word, e.phonetic, e.pos, e.meaning, e.definition])) },
    { name: '原始字段哈希一致', ok: after.hash === before.hash }
  ];

  return { before, steps, after, checks };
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
    const ev = async (expr, timeout = 300000) => {
      const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4000);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }
    const out = await ev(`(${PILOT.toString()})()`, 900000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), profile: PROFILE, ...out }, null, 1));
    const pass = out.checks.filter(c => c.ok).length;
    console.log(`\nSUMMARY ${pass}/${out.checks.length}`);
    try { await send('Browser.close'); } catch (e) { }
    process.exit(pass === out.checks.length ? 0 : 1);
  } finally { chrome.kill(); }
})();
