import { spawn } from 'child_process';
import fs from 'fs';

/* 20 条批量试用（正式库，经授权）：
 * 22 条入批，其中 20 条标记核对、2 条故意不核对 → 批量确认应只放行 20 条。
 * 完成后全部撤销，字段哈希必须与试用前一致。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9528);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-batch20-2026-11-26.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function BATCH20() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const all = await TB.entries(B.id, true);
  const hash = list => { let h = 2166136261; list.slice().sort((a, b) => a.id.localeCompare(b.id)).forEach(e => { const s = [e.id, e.word, e.phonetic, e.pos, e.meaning, e.definition].join('\u0001'); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } }); return (h >>> 0).toString(16); };
  const clean = async list => {
    for (const e0 of list) {
      const e = (await TB.entries(B.id, true)).find(x => x.id === e0.id); if (!e) continue;
      if (e.confirmed) { try { await tbUnconfirmEntry(B, e, { note: '批量试用清理' }); } catch (err) { } }
      const cur = (await TB.entries(B.id, true)).find(x => x.id === e0.id);
      if (cur) { ['reviewStatus', 'review', 'contentCompleteness', 'issues', 'schemaVersion'].forEach(k => delete cur[k]); cur.updatedAt = Date.now(); await DB.put('bookentries', cur); }
    }
  };

  /* 选 22 条：p6 起，四个核心字段齐全 */
  const picked = all.filter(e => e.pageNo >= 6 && e.pageNo <= 12 && e.word && e.phonetic && e.pos && e.meaning)
    .sort((a, b) => (a.pageNo - b.pageNo) || (a.order - b.order)).slice(0, 22);
  const toVerify = picked.slice(0, 20);
  const leftUnverified = picked.slice(20);

  await clean(picked);
  const fresh = await TB.entries(B.id, true);
  const before = {
    words: (STATE.words || []).length,
    textbookWords: (STATE.words || []).filter(w => w.origin === 'textbook').length,
    confirmed: fresh.filter(e => e.confirmed).length,
    hash: hash(picked.map(e => fresh.find(x => x.id === e.id)).filter(Boolean)),
    picked: picked.map(e => ({ p: e.pageNo, word: e.word }))
  };

  /* 1. 标记 20 条已核对 */
  const verifyLogs = [];
  for (const e0 of toVerify) {
    const e = (await TB.entries(B.id, true)).find(x => x.id === e0.id);
    const r = await tbMarkEntryVerified(B, e, { note: '批量试用：人工核对' });
    verifyLogs.push(r.log.actionId);
  }
  const afterVerify = await TB.entries(B.id, true);
  const gate = picked.map(e0 => {
    const e = afterVerify.find(x => x.id === e0.id);
    const g = TB.admissionCheck(e, B);
    return { word: e.word, p: e.pageNo, ok: g.ok, codes: g.reasons.map(r => r.code) };
  });

  /* 2. 批量确认 22 条（2 条应被拦） */
  const batchList = picked.map(e0 => afterVerify.find(x => x.id === e0.id));
  const t0 = Date.now();
  const r = await TB.confirmEntries(batchList, B);
  const afterConfirm = await TB.entries(B.id, true);
  const study = await TB.studyEntries(B.id);
  const confirmLogs = (await tbReviewActions(B.id)).filter(l => l.action === 'confirm' && l.at >= t0 && !l.undone).map(l => l.actionId);

  const step2 = {
    merged: r.merged, skipped: r.skipped,
    blocked: (r.blocked || []).map(x => ({ word: x.word, page: x.pageNo, first: x.reasons[0] && x.reasons[0].code })),
    library: { words: (STATE.words || []).length, textbookWords: (STATE.words || []).filter(w => w.origin === 'textbook').length },
    studyEntries: study.length,
    confirmedInBatch: afterConfirm.filter(e => picked.some(p => p.id === e.id) && e.confirmed).length
  };

  /* 3. 撤销 20 条确认 */
  for (const id of [...confirmLogs].reverse()) await tbReviewActionUndo(id);
  const afterUndoConfirm = await TB.entries(B.id, true);

  /* 4. 撤销 20 条核对 */
  for (const id of [...verifyLogs].reverse()) await tbReviewActionUndo(id);
  const afterUndoVerify = await TB.entries(B.id, true);

  const finalPicked = picked.map(e0 => afterUndoVerify.find(x => x.id === e0.id)).filter(Boolean);
  const after = {
    words: (STATE.words || []).length,
    textbookWords: (STATE.words || []).filter(w => w.origin === 'textbook').length,
    confirmed: afterUndoVerify.filter(e => e.confirmed).length,
    withStatus: finalPicked.filter(e => e.reviewStatus).length,
    hash: hash(finalPicked)
  };

  const checks = [
    { name: '20 条核对后准入通过、2 条未核对被拦', ok: gate.filter(g => g.ok).length === 20 && gate.filter(g => !g.ok && g.codes.includes('not_verified')).length === 2 },
    { name: '批量结果：合并 20、拦截 2', ok: r.merged === 20 && (r.blocked || []).length === 2 },
    { name: '被拦条目原因含 not_verified', ok: (r.blocked || []).every(x => x.reasons.some(y => y.code === 'not_verified')) },
    { name: '确认后词库 36→56，教材词 20', ok: step2.library.words === before.words + 20 && step2.library.textbookWords === 20 },
    { name: '可学习词条 = 20', ok: step2.studyEntries === 20 },
    { name: '批量内 confirmed = 20', ok: step2.confirmedInBatch === 20 },
    { name: '撤销确认后词库回到 36、教材词 0', ok: after.words === before.words && after.textbookWords === 0 },
    { name: '撤销确认后 confirmed 全部为 0', ok: afterUndoConfirm.filter(e => picked.some(p => p.id === e.id) && e.confirmed).length === 0 },
    { name: '撤销核对后 22 条均无 reviewStatus', ok: after.withStatus === 0 },
    { name: '22 条字段哈希与试用前一致', ok: after.hash === before.hash }
  ];

  return {
    before, gate, step2,
    afterUndoConfirm: afterUndoConfirm.filter(e => picked.some(p => p.id === e.id)).map(e => ({ word: e.word, confirmed: e.confirmed, master: e.masterWordId || '', status: e.reviewStatus || null })),
    after, checks,
    logs: { verify: verifyLogs.length, confirm: confirmLogs.length }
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
    const out = await ev(`(${BATCH20.toString()})()`, 900000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), profile: PROFILE, ...out }, null, 1));
    const pass = out.checks.filter(c => c.ok).length;
    console.log(`\nSUMMARY ${pass}/${out.checks.length}`);
    try { await send('Browser.close'); } catch (e) { }
    process.exit(pass === out.checks.length ? 0 : 1);
  } finally { chrome.kill(); }
})();
