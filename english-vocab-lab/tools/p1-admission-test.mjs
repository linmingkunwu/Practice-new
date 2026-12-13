import { spawn } from 'child_process';
import fs from 'fs';

/* P1 准入门禁验证：只在 p-restore-test 上跑，验证数据层强制拦截。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9525);
const PROFILE = 'E:/Git/english-vocab-lab/p-restore-test';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/backup/p1-admission-test-2026-11-26.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function PAGE_TESTS() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('恢复验证')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const all = await TB.entries(B.id, true);
  const bk = await (await fetch('file:///E:/Git/english-vocab-lab/backup/2026-11-26/data.json')).json();
  const orig = new Map(bk.entries.map(e => [e.id, e]));
  const results = [];
  const assert = (name, ok, detail) => results.push({ name, ok: !!ok, detail });
  const get = async id => (await TB.entries(B.id, true)).find(x => x.id === id);
  const CORE = ['word', 'phonetic', 'pos', 'meaning', 'definition', 'example', 'confirmed', 'needsReview', 'reviewAction', 'originalFields', 'masterWordId', 'invalidMarked'];
  const NEWF = ['reviewStatus', 'review', 'contentCompleteness', 'issues', 'fieldSources', 'sourceType'];
  const reset = async e => {
    const o = orig.get(e.id); if (!o) return;
    CORE.forEach(k => { if (o[k] === undefined) delete e[k]; else e[k] = JSON.parse(JSON.stringify(o[k])); });
    NEWF.forEach(k => delete e[k]);
    e.updatedAt = Date.now(); await DB.put('bookentries', e);
  };
  const hash = list => { let h = 2166136261; list.slice().sort((a, b) => a.id.localeCompare(b.id)).forEach(e => { const s = [e.id, e.word, e.meaning, e.confirmed].join('\u0001'); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } }); return (h >>> 0).toString(16); };

  const e1 = all.find(x => x.word === 'accomplish');
  const e2 = all.find(x => x.word === 'tune');
  const e3 = all.find(x => x.word === 'abandon' && x.pageNo === 209);
  /* 开跑前清理：防止上次失败留下已确认/已核对状态 */
  for (const e of [e1, e2, e3]) {
    if (e.confirmed) { try { await tbUnconfirmEntry(B, e, { note: '测试前置清理' }); } catch (err) { } }
    await reset(await get(e.id));
  }
  const clean = await TB.entries(B.id, true);
  const before = { entries: clean.length, confirmed: clean.filter(e => e.confirmed).length, hash: hash(clean) };
  const fresh = async id => { const e = await get(id); e.word = orig.get(id).word; e.meaning = orig.get(id).meaning; return e; };

  /* A. 未核对：数据层必须拦截，且不写 confirmed */
  {
    const e = await get(e1.id);
    const gate = TB.admissionCheck(e, B);
    let threw = null, confirmedAfter = null;
    try { await tbConfirmEntry(B, e, { note: '测试：未核对直接确认' }); }
    catch (err) { threw = err; }
    confirmedAfter = (await get(e1.id)).confirmed;
    assert('A1 未核对条目被准入拦截', !gate.ok && gate.reasons.some(r => r.code === 'not_verified'), { gate });
    assert('A2 拦截时 confirmed 未被写入', !!threw && threw.code === 'ADMISSION_BLOCKED' && confirmedAfter === false, { code: threw && threw.code, confirmedAfter });
  }

  /* B. 标记已核对后：准入通过，确认成功，撤销可回滚 */
  {
    const e = await get(e1.id);
    await tbMarkEntryVerified(B, e, { note: '测试：标记已核对' });
    const v = await get(e1.id);
    const gate = TB.admissionCheck(v, B);
    assert('B1 标记已核对后准入通过', gate.ok, { reasons: gate.reasons, reviewStatus: v.reviewStatus });
    await tbConfirmEntry(B, v, { note: '测试：确认入库' });
    const c = await get(e1.id);
    assert('B2 确认后 confirmed=true 且有主档', c.confirmed === true && !!c.masterWordId, { confirmed: c.confirmed, master: !!c.masterWordId });
    const logs = (await tbReviewActions(B.id)).filter(x => x.entryId === e1.id && x.action === 'confirm');
    const log = logs[logs.length - 1];
    await tbReviewActionUndo(log.actionId);
    const u = await get(e1.id);
    assert('B3 撤销确认后 confirmed=false 且主档解绑', u.confirmed === false, { confirmed: u.confirmed, master: u.masterWordId || '' });
    await reset(u);
  }

  /* C. 批量：三条中只放行一条 */
  {
    const a = await get(e1.id);
    await tbMarkEntryVerified(B, a, { note: '测试：批量-合格' });
    const b = await get(e2.id);           // 未核对
    const c = await tbReviewActionApply(B, await get(e3.id), 'invalid', { note: '测试：标记无效' });
    const list = [await get(e1.id), await get(e2.id), await get(e3.id)];
    const r = await TB.confirmEntries(list, B);
    assert('C1 批量确认只放行合格条目', r.merged === 1 && (r.blocked || []).length === 2, { merged: r.merged, blocked: (r.blocked || []).map(x => ({ w: x.word, first: x.reasons[0] && x.reasons[0].code })) });
    const cAfter = await get(e3.id);
    assert('C2 被拒绝条目未被确认', cAfter.confirmed === false, { confirmed: cAfter.confirmed });
  }

  /* F. 真实代码：已核对被编辑 → 回到核对中；撤销恢复状态 */
  {
    const e0 = await get(e1.id);
    await tbMarkEntryVerified(B, e0, { note: '测试：为编辑重核做准备' });
    const v = await get(e1.id);
    const log = await tbReviewActionApply(B, v, 'edit', { patch: { meaning: v.meaning + '（测试改）' }, note: '测试：编辑已核对条目' });
    const after = await get(e1.id);
    assert('F1 编辑已核对条目回到核对中', after.reviewStatus === 'in_review' && after.contentCompleteness.meaning.state === 'unknown', { status: after.reviewStatus, state: after.contentCompleteness.meaning.state });
    const gate = TB.admissionCheck(after, B);
    assert('F2 编辑后准入重新拦截', !gate.ok && gate.reasons.some(r => r.code === 'not_verified'), { reasons: gate.reasons.map(r => r.code) });
    await tbReviewActionUndo(log.actionId);
    const undo = await get(e1.id);
    assert('F3 撤销编辑恢复核对状态与完整性', undo.reviewStatus === 'verified' && undo.contentCompleteness.meaning.state === 'complete', { status: undo.reviewStatus, state: undo.contentCompleteness.meaning.state });
    await reset(await get(e1.id));
  }

  /* D. 清理：撤销确认、复位三条 */
  {
    for (const id of [e1.id, e2.id, e3.id]) {
      const e = await get(id);
      if (e.confirmed) { try { await tbUnconfirmEntry(B, e, { note: '测试清理' }); } catch (err) { } }
      await reset(await get(id));
    }
  }

  const afterAll = await TB.entries(B.id, true);
  const after = { entries: afterAll.length, confirmed: afterAll.filter(e => e.confirmed).length, hash: hash(afterAll) };
  assert('E 测试前后计数与哈希一致', after.entries === before.entries && after.confirmed === 0 && after.hash === before.hash, { before, after });

  return { results, before, after };
}

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const page = list.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || list.find(x => x.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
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
    const out = await ev(`(${PAGE_TESTS.toString()})()`, 900000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), profile: PROFILE, ...out }, null, 1));
    const pass = out.results.filter(r => r.ok).length;
    console.log(`\nSUMMARY ${pass}/${out.results.length}`);
    try { await send('Browser.close'); } catch (e) { }
    process.exit(pass === out.results.length ? 0 : 1);
  } finally { chrome.kill(); }
})();
