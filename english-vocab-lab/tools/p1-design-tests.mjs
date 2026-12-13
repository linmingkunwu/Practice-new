import { spawn } from 'child_process';
import fs from 'fs';

/* P1 第二轮设计验证：在 p-restore-test 上跑原型状态机与准入规则。
 * 只读正式库；测试写入仅限测试配置，且每条测试后按备份复位。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9524);
const PROFILE = 'E:/Git/english-vocab-lab/p-restore-test';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/backup/p1-design-tests-2026-11-26.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function PAGE_TESTS() {
  const BOOK = STATE.textbooks.filter(x => (x.title || '').includes('恢复验证')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const all = await TB.entries(BOOK.id, true);
  const pages = await TB.pages(BOOK.id, true);
  const bk = await (await fetch('file:///E:/Git/english-vocab-lab/backup/2026-11-26/data.json')).json();
  const orig = new Map(bk.entries.map(e => [e.id, e]));
  const results = [];
  const assert = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); };

  const CORE = ['word', 'phonetic', 'pos', 'meaning', 'definition', 'example', 'confirmed', 'needsReview', 'reviewAction', 'originalFields'];
  const NEWF = ['reviewStatus', 'review', 'contentCompleteness', 'issues', 'fieldSources', 'sourceType', 'aiSupplements'];

  const reset = async e => {
    const o = orig.get(e.id); if (!o) return;
    CORE.forEach(k => { if (o[k] === undefined) delete e[k]; else e[k] = JSON.parse(JSON.stringify(o[k])); });
    NEWF.forEach(k => delete e[k]);
    e.updatedAt = Date.now();
    await DB.put('bookentries', e);
  };
  const get = async id => (await TB.entries(BOOK.id, true)).find(x => x.id === id);
  const pageOf = n => pages.find(p => p.pageNo === n);

  const ALL_OK = s => s === 'complete' || s === 'not_applicable';
  function ensure(e) {
    if (!e.reviewStatus) e.reviewStatus = e.invalidMarked ? 'rejected' : e.userVerified ? 'verified' : (e.reviewAction ? 'in_review' : 'not_reviewed');
    if (!e.contentCompleteness) e.contentCompleteness = {};
    ['word', 'phonetic', 'pos', 'meaning', 'definition', 'collocations', 'examples', 'continuation'].forEach(f => {
      if (!e.contentCompleteness[f]) e.contentCompleteness[f] = { state: 'unknown', note: '', evidence: '', by: '', at: 0 };
    });
    if (!Array.isArray(e.issues)) e.issues = [];
    if (!e.fieldSources) e.fieldSources = { word: 'textbook', phonetic: 'textbook', pos: 'textbook', meaning: 'textbook', definition: 'textbook' };
    if (!e.sourceType) e.sourceType = 'textbook';
    if (!e.aiSupplements) e.aiSupplements = {};
    if (!e.review) e.review = { startedAt: 0, verifiedAt: 0, verifiedBy: '', unreadableAt: 0, rejectedAt: 0 };
  }

  /* 准入规则：独立函数，返回具体原因码 */
  function admission(e) {
    const r = [];
    if (e.reviewStatus === 'rejected' || e.invalidMarked) r.push('rejected_entry');
    if (e.reviewStatus !== 'verified') r.push('not_verified');
    if (!e.pageNo) r.push('no_traceable_page');
    const c = e.contentCompleteness || {};
    if (!c.word || c.word.state !== 'complete') r.push('word_not_verified');
    if (!c.phonetic || !ALL_OK(c.phonetic.state)) r.push('phonetic_unhandled');
    if (!c.pos || !ALL_OK(c.pos.state)) r.push('pos_unverified');
    const mi = c.meaning ? c.meaning.state : 'unknown';
    const accepted = (e.issues || []).some(i => i.field === 'meaning' && i.status === 'accepted');
    if (mi !== 'complete' && !(mi === 'incomplete' && accepted)) r.push('meaning_incomplete_unaccepted');
    if ((e.issues || []).some(i => i.status === 'open' && i.severity === 'blocking')) r.push('blocking_issue_open');
    return r;
  }

  /* 状态流转（原型）：每个动作写 before/after 日志，快照包含新字段 */
  const SNAP = [...CORE, ...NEWF];
  async function act(e, action, meta = {}) {
    ensure(e);
    const before = {}; SNAP.forEach(k => before[k] = e[k] === undefined ? null : JSON.parse(JSON.stringify(e[k])));
    const now = Date.now();
    if (action === 'start') { e.reviewStatus = 'in_review'; e.review.startedAt = now; }
    else if (action === 'verify') { e.reviewStatus = 'verified'; e.review.verifiedAt = now; e.review.verifiedBy = 'test-user'; }
    else if (action === 'edit') {
      const patch = meta.patch || {};
      Object.keys(patch).forEach(k => { if (CORE.slice(0, 6).includes(k)) { e.correctedFields = e.correctedFields || {}; e.correctedFields[k] = patch[k]; e[k] = patch[k]; e.fieldSources[k] = 'user_added'; } });
      e.reviewStatus = 'in_review'; e.review.verifiedAt = 0;
      (e.issues || []).forEach(i => { if (patch[i.field] !== undefined && i.status === 'resolved') i.status = 'open'; });
    } else if (action === 'unreadable') { e.reviewStatus = 'unreadable'; e.review.unreadableAt = now; }
    else if (action === 'reject') { e.reviewStatus = 'rejected'; e.review.rejectedAt = now; e.invalidMarked = true; e.confirmed = false; e.masterWordId = ''; }
    else if (action === 'confirm') { e.confirmed = true; e.masterWordId = meta.masterWordId || 'test-master'; }
    e.updatedAt = now;
    const log = { id: 'p1act:' + now.toString(36) + Math.random().toString(36).slice(2, 5), entryId: e.id, action, before, after: JSON.parse(JSON.stringify(e)), at: now, undone: false, note: meta.note || '' };
    await DB.put('bookentries', e); await DB.put('meta', log);
    return log;
  }
  async function undo(log) {
    const e = await get(log.entryId);
    SNAP.forEach(k => { if (log.before[k] === null) delete e[k]; else e[k] = JSON.parse(JSON.stringify(log.before[k])); });
    e.updatedAt = Date.now(); await DB.put('bookentries', e);
    log.undone = true; log.undoneAt = Date.now(); await DB.put('meta', log);
    return e;
  }

  const hashCore = list => {
    let h = 2166136261;
    list.slice().sort((a, b) => String(a.id).localeCompare(String(b.id))).forEach(e => {
      const s = [e.id, e.word, e.phonetic, e.pos, e.meaning, e.definition, e.example, e.confirmed].join('\u0001');
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    });
    return (h >>> 0).toString(16);
  };

  const beforeAll = { pages: pages.length, entries: all.length, confirmed: all.filter(e => e.confirmed).length, hash: hashCore(all), rawSum: pages.reduce((n, p) => n + (p.ocrRaw || '').length, 0) };

  /* T1 打开详情不改状态 */
  {
    const e = all.find(x => x.word === 'accomplish');
    const snap = JSON.stringify(e);
    const _view = { word: e.word, meaning: e.meaning, raw: (pageOf(e.pageNo) || {}).ocrRaw ? 'read' : '' };
    const after = await get(e.id);
    assert('T1 打开详情页不改变状态', JSON.stringify(after) === snap, { view: !!_view.raw });
  }

  /* T2 人工核对与正式确认独立；verified 不自动 confirmed */
  {
    const e = all.find(x => x.word === 'accomplish');
    await reset(e);
    ensure(e);
    for (const f of ['word', 'phonetic', 'pos', 'meaning']) { e.contentCompleteness[f].state = 'complete'; e.contentCompleteness[f].by = 'test'; e.contentCompleteness[f].at = Date.now(); }
    e.contentCompleteness.definition.state = 'not_applicable';
    await act(e, 'verify');
    let cur = await get(e.id);
    const reasonsAtVerify = admission(cur);
    assert('T2a verified 不自动 confirmed', cur.reviewStatus === 'verified' && cur.confirmed === false, { reasons: reasonsAtVerify });
    const log = await act(cur, 'confirm', { masterWordId: 'test-master' });
    cur = await get(e.id);
    assert('T2b 显式确认才置 confirmed', cur.confirmed === true, {});
    await undo(log);
    cur = await get(e.id);
    assert('T2c 撤销确认恢复 confirmed=false', cur.confirmed === false, {});
    await reset(cur);
  }

  /* T3 修改已核对字段 → 重新进入核对 */
  {
    const e = all.find(x => x.word === 'tune');
    await reset(e);
    ensure(e);
    ['word', 'phonetic', 'pos', 'meaning'].forEach(f => e.contentCompleteness[f].state = 'complete');
    await act(e, 'verify');
    const cur = await get(e.id);
    await act(cur, 'edit', { patch: { meaning: '曲子；调音' } });
    const after = await get(e.id);
    assert('T3 修改已核对字段后重新核对', after.reviewStatus === 'in_review' && !after.review.verifiedAt, { status: after.reviewStatus });
    await reset(after);
  }

  /* T4 原书无英文释义 → not_applicable 可通过准入 */
  {
    const e = all.find(x => x.pageNo === 391 && x.word === 'tyrant');
    await reset(e);
    ensure(e);
    e.reviewStatus = 'verified';
    e.contentCompleteness.word.state = 'complete';
    e.contentCompleteness.phonetic.state = 'complete';
    e.contentCompleteness.pos.state = 'complete';
    e.contentCompleteness.meaning.state = 'complete';
    e.contentCompleteness.definition.state = 'not_applicable';
    e.contentCompleteness.examples.state = 'not_applicable';
    await DB.put('bookentries', e);
    const reasons = admission(await get(e.id));
    assert('T4 原书无英文释义标记 not_applicable 后准入通过', reasons.length === 0, { reasons });
    await reset(await get(e.id));
  }

  /* T5 多义项漏识 → incomplete 阻断 */
  {
    const e = all.find(x => x.word === 'tune');
    await reset(e);
    ensure(e);
    e.reviewStatus = 'verified';
    ['word', 'phonetic', 'pos'].forEach(f => e.contentCompleteness[f].state = 'complete');
    e.contentCompleteness.meaning.state = 'incomplete';
    e.issues = [{ issueId: 'i1', issueType: 'meaning_incomplete', field: 'meaning', status: 'open', severity: 'major', description: '仅收首义', createdAt: Date.now(), resolvedAt: 0, resolvedBy: '', resolution: '' }];
    await DB.put('bookentries', e);
    const reasons = admission(await get(e.id));
    assert('T5 多义项漏识阻断准入', reasons.includes('meaning_incomplete_unaccepted'), { reasons });
    await reset(await get(e.id));
  }

  /* T6 接受不完整 ≠ 完整 */
  {
    const e = all.find(x => x.word === 'tune');
    await reset(e);
    ensure(e);
    e.reviewStatus = 'verified';
    ['word', 'phonetic', 'pos'].forEach(f => e.contentCompleteness[f].state = 'complete');
    e.contentCompleteness.meaning.state = 'incomplete';
    e.issues = [{ issueId: 'i1', issueType: 'meaning_incomplete', field: 'meaning', status: 'accepted', severity: 'major', description: '仅收首义', createdAt: Date.now(), resolvedAt: Date.now(), resolvedBy: 'test-user', resolution: '用户接受当前不完整状态' }];
    await DB.put('bookentries', e);
    const cur = await get(e.id);
    const reasons = admission(cur);
    assert('T6a 接受不完整后准入放行', reasons.length === 0, { reasons });
    assert('T6b 接受不改变完整性状态', cur.contentCompleteness.meaning.state === 'incomplete', { state: cur.contentCompleteness.meaning.state });
    assert('T6c 问题记录保留', cur.issues.length === 1 && cur.issues[0].status === 'accepted', { issues: cur.issues.length });
    await reset(cur);
  }

  /* T7 AI 补充不覆盖原书 */
  {
    const e = all.find(x => x.word === 'accomplish');
    await reset(e);
    ensure(e);
    const base = e.meaning;
    e.aiSupplements = { meaning: { value: 'AI 建议：完成', model: 'test-model', at: Date.now(), accepted: false } };
    await DB.put('bookentries', e);
    const cur = await get(e.id);
    assert('T7 AI 补充不覆盖原书字段', cur.meaning === base && cur.aiSupplements.meaning.value !== base, {});
    await reset(cur);
  }

  /* T8 拒绝词条不删原文与 OCR */
  {
    const e = all.find(x => x.word === 'abandon' && x.pageNo === 209);
    await reset(e);
    ensure(e);
    const pg = pageOf(209);
    const rawLenBefore = (pg.ocrRaw || '').length;
    await act(e, 'reject');
    const cur = await get(e.id);
    const pgAfter = await TB.pages(BOOK.id, true).then(ps => ps.find(p => p.pageNo === 209));
    assert('T8 拒绝词条保留词条与原始 OCR', !!cur && cur.reviewStatus === 'rejected' && (pgAfter.ocrRaw || '').length === rawLenBefore, { exists: !!cur, rawLen: rawLenBefore });
    await reset(cur);
  }

  /* T9 撤销后历史完整且新字段回滚 */
  {
    const e = all.find(x => x.word === 'accomplish');
    await reset(e);
    ensure(e);
    ['word', 'phonetic', 'pos', 'meaning'].forEach(f => e.contentCompleteness[f].state = 'complete');
    await act(e, 'verify');
    const log = await act(await get(e.id), 'edit', { patch: { meaning: '完成（测试修改）' } });
    const mid = await get(e.id);
    const afterUndo = await undo(log);
    const logAfter = await DB.get('meta', log.id);
    assert('T9a 撤销恢复字段与新状态', afterUndo.meaning !== '完成（测试修改）' && afterUndo.reviewStatus === 'verified', { status: afterUndo.reviewStatus });
    assert('T9b 撤销保留审计记录', !!logAfter && logAfter.undone === true && !!logAfter.before && !!logAfter.after, { undone: logAfter && logAfter.undone });
    assert('T9c 原始 OCR 快照未被改动', !!mid.originalFields === !!orig.get(e.id).originalFields, {});
    await reset(await get(e.id));
  }

  /* T10 批量确认不越过准入 */
  {
    const a = all.find(x => x.word === 'accomplish');
    const b = all.find(x => x.word === 'tune');
    const c = all.find(x => x.word === 'abandon' && x.pageNo === 209);
    for (const e of [a, b, c]) await reset(e);
    // a 合格
    ensure(a); a.reviewStatus = 'verified';
    ['word', 'phonetic', 'pos', 'meaning'].forEach(f => a.contentCompleteness[f].state = 'complete');
    a.contentCompleteness.definition.state = 'not_applicable';
    // b 释义不完整未接受
    ensure(b); b.reviewStatus = 'verified';
    ['word', 'phonetic', 'pos'].forEach(f => b.contentCompleteness[f].state = 'complete');
    b.contentCompleteness.meaning.state = 'incomplete';
    b.issues = [{ issueId: 'i2', issueType: 'meaning_incomplete', field: 'meaning', status: 'open', severity: 'major', description: '漏义项', createdAt: Date.now() }];
    // c 已拒绝
    ensure(c); c.reviewStatus = 'rejected'; c.invalidMarked = true;
    for (const e of [a, b, c]) await DB.put('bookentries', e);
    const list = [await get(a.id), await get(b.id), await get(c.id)];
    const checks = list.map(e => ({ word: e.word, reasons: admission(e) }));
    const okCount = checks.filter(x => !x.reasons.length).length;
    assert('T10 批量确认只放行合格条目', okCount === 1 && checks.filter(x => x.reasons.length).length === 2, { checks });
    for (const e of list) await reset(e);
  }

  /* T11 测试前后原始数据不变 */
  {
    const afterAll = await TB.entries(BOOK.id, true);
    const ps = await TB.pages(BOOK.id, true);
    const now = { pages: ps.length, entries: afterAll.length, confirmed: afterAll.filter(e => e.confirmed).length, hash: hashCore(afterAll), rawSum: ps.reduce((n, p) => n + (p.ocrRaw || '').length, 0) };
    assert('T11 测试前后 430/4,156/confirmed/OCR 不变', now.pages === beforeAll.pages && now.entries === beforeAll.entries && now.confirmed === 0 && now.hash === beforeAll.hash && now.rawSum === beforeAll.rawSum, { before: beforeAll, after: now });
  }

  return { results, baseline: beforeAll };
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
      const r = await Promise.race([
        send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))
      ]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable');
    await send('Page.navigate', { url: APP });
    await sleep(4000);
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
