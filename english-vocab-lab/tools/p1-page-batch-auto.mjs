import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9802, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [406, 407, 408, 409, 410, 411, 412, 413, 414, 415];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  /* --- P406（图上 57 条，库内 57 条，对平）--- */
  '406|baby-sit': { phonetic: '/ˈbeɪbisɪt/' },
  '406|bachelor': { phonetic: '/ˈbætʃələ/' },
  '406|cadet': { phonetic: '/kəˈdet/' },
  '406|cadre': { phonetic: '/ˈkɑːdə/' },
  '406|dealer': { phonetic: '/ˈdiːlə/' },
  '406|headmistress': { phonetic: '/ˌhedˈmɪstrɪs/' },
  '406|salesclerk': { phonetic: '/ˈseɪlzklɑːk/' },
  '406|caretaker': { phonetic: '/ˈkeəˌteɪkə/' },
  '406|janitor': { phonetic: '/ˈdʒænɪtə/' },
  '406|headman': { phonetic: '/ˈhedmən/' },
  '406|secrecy': { phonetic: '/ˈsiːkrəsi/' },
  '406|secretarial': { phonetic: '/ˌsekrɪˈteəriəl/' },
  '406|secretariat': { phonetic: '/ˌsekrəˈteəriət/' },
  '406|rower': { phonetic: '/ˈrəʊə/' },
  '406|stockbroker': { phonetic: '/ˈstɒkˌbrəʊkə/' },
  '406|stockholder': { phonetic: '/ˈstɒkˌhəʊldə/' },
  '406|veteran': { pos: 'n. / a.', meaning: 'n. 老兵,老手 a. 老兵的,富有经验的' },
  '406|plumber': { phonetic: '/ˈplʌmə/' },
  '406|electrician': { phonetic: '/ˌɪlekˈtrɪʃən/' },
  '406|middleman': { phonetic: '/ˈmɪdlmæn/' },
  '406|cobbler': { phonetic: '/ˈkɒblə/' },
  '406|messenger': { phonetic: '/ˈmesɪndʒə/' },
  '406|innkeeper': { phonetic: '/ˈɪŋkiːpə/' },
  '406|firefighter': { phonetic: '/ˈfaɪəˌfaɪtə/' },
  '406|fire-drill': { phonetic: '/ˈfaɪədrɪl/' },
  '406|constable': { phonetic: '/ˈkʌnstəbl/' },
  '406|governess': { phonetic: '/ˈɡʌvənɪs/' },
  '406|don': { pos: 'n. / vt.', meaning: 'n. 西班牙人名前的尊称;教师 vt. 穿上,戴上' },
  '406|foreman': { phonetic: '/ˈfɔːmən/' },
  '406|vendor': { phonetic: '/ˈvendə/' },
  '406|butler': { phonetic: '/ˈbʌtlə/' },
  '406|dresser': { phonetic: '/ˈdresə/' },
  '406|practitioner': { phonetic: '/prækˈtɪʃənə/' },
  '406|troubleshooter': { phonetic: '/ˈtrʌbəlʃuːtə/' },
  '406|miner': { phonetic: '/ˈmaɪnə/' },
  '406|courier': { phonetic: '/ˈkʊriə/' },
  '406|housebreaker': { phonetic: '/ˈhaʊsˌbreɪkə/' },
  '406|landlady': { phonetic: '/ˈlændˌleɪdi/' },
  '406|landlord': { phonetic: '/ˈlændlɔːd/' },
  '406|hairdresser': { phonetic: '/ˈheəˌdresə/' },
  '406|barber': { phonetic: '/ˈbɑːbə/' },
  '406|chauffeur': { phonetic: '/ˈʃəʊfə/' },
  '406|marker': { phonetic: '/ˈmɑːkə/' },

  /* --- P407（图上 69 条 + 短语行 poverty-stricken，库内 70 条）--- */
  '407|mayor': { phonetic: '/meə/' },
  '407|guardian': { phonetic: '/ˈɡɑːdiən/' },
  '407|usher': { phonetic: '/ˈʌʃə/', pos: 'n. / vt.', meaning: 'n. 迎宾员 vt. 引(进)' },
  '407|manpower': { phonetic: '/ˈmænpaʊə/' },
  '407|workload': { phonetic: '/ˈwɜːkləʊd/' },
  '407|recess': { phonetic: '/rɪˈses/', pos: 'n. / vt.', meaning: 'n. 工间休息;壁凹,壁橱;隐秘处 vt. 使凹进' },
  '407|closet': { phonetic: '/ˈklɒzɪt/' },
  '407|sidelight': { phonetic: '/ˈsaɪdlaɪt/' },
  '407|tier': { phonetic: '/tɪə/' },
  '407|couch': { phonetic: '/kaʊtʃ/' },
  '407|settee': { phonetic: '/seˈtiː/' },
  '407|sideboard': { meaning: '餐具柜;[pl.]腮须' },
  '407|locker': { phonetic: '/ˈlɒkə/' },
  '407|dryer/drier': { phonetic: '/ˈdraɪə/' },
  '407|headset': { meaning: '头戴式受话器,耳机' },
  '407|semi-conductor': { phonetic: '/ˌsemikənˈdʌktə/' },
  '407|transistor': { phonetic: '/trænˈsɪstə/' },
  '407|hoover': { phonetic: '/ˈhuːvə/', pos: 'v. / n.', meaning: 'v. 用真空吸尘器吸尘 n. 真空吸尘器' },
  '407|roller': { phonetic: '/ˈrəʊlə/' },
  '407|spotlight': { phonetic: '/ˈspɒtlaɪt/' },
  '407|pager': { phonetic: '/ˈpeɪdʒə/' },
  '407|clout': { pos: 'n. / v.', meaning: 'n. 敲,打;影响力 v. 敲击' },
  '407|flick': { phonetic: '/flɪk/' },
  '407|sever': { phonetic: '/ˈsevə/' },
  '407|untie': { phonetic: '/ˌʌnˈtaɪ/' },
  '407|duster': { phonetic: '/ˈdʌstə/' },

  /* --- P408（图上 54 条，库内 54 条，对平）--- */
  '408|cord': { phonetic: '/kɔːd/' },
  '408|thumbtack': { phonetic: '/ˈθʌmtæk/' },
  '408|hoe': { pos: 'n. / v.', meaning: 'n. 锄头 v. 锄' },
  '408|spanner': { phonetic: '/ˈspænə/' },
  '408|spike': { pos: 'n. / vt.', meaning: 'n. 钉状物;鞋钉 vt. 用钉钉' },
  '408|whip': { pos: 'n. / v.', meaning: 'n. 鞭子 v. 用鞭子抽;搅打成糊状' },
  '408|horsewhip': { phonetic: '/ˈhɔːswɪp/' },
  '408|sling': { pos: 'vt. / n.', meaning: 'vt. 投掷,抛;吊起 n. 吊链' },
  '408|buckle': { pos: 'n. / v.', meaning: 'n. 扣环 v. 用扣环扣住;(使)弯曲;屈服' },
  '408|scythe': { pos: 'n. / v.', meaning: 'n. 大镰刀 v. 以大镰刀割' },
  '408|shovel': { pos: 'n. / v.', meaning: 'n. 铲,锹 v. 铲起' },
  '408|fishing-rod': { phonetic: '/ˈfɪʃɪŋrɒd/' },
  '408|pad': { pos: 'n. / vt.', meaning: 'n. 衬垫;便笺簿 vt. 填塞' },
  '408|mop': { pos: 'n. / v.', meaning: 'n. 拖把 v. 用拖把擦' },
  '408|utensil': { phonetic: '/juːˈtensl/' },
  '408|sieve': { pos: 'n. / v.', meaning: 'n. 漏勺,筛子 v. 筛分' },
  '408|rolling-pin': { phonetic: '/ˈrəʊlɪŋpɪn/' },
  '408|saucepan': { phonetic: '/ˈsɔːspən/' },
  '408|mug': { pos: 'n. / v.', meaning: 'n. （有柄的）大杯子 v. 抢劫' }
};

/* P409–P415 为附录1 词根词缀表、附录2 热词、单词自测表与索引，图上 0 条词条，无需补录 */
const ADDS = [];

async function RUN(payload) {
  const { fix, adds, pages, apply, by } = payload;
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  let es = await TB.entries(B.id, true);
  const fixes = [];
  for (const e of es) {
    const k = e.pageNo + '|' + String(e.word || '').toLowerCase();
    const f = fix[k]; if (!f) continue;
    if (e.verifiedBy === 'user') { fixes.push({ page: e.pageNo, word: e.word, skipped: 'verifiedBy=user' }); continue; }
    const before = {}; const after = {};
    for (const key of Object.keys(f)) {
      before[key] = e[key];
      if (String(e[key] || '') === String(f[key] || '')) continue;
      after[key] = f[key];
    }
    if (!Object.keys(after).length) continue;
    fixes.push({ page: e.pageNo, word: e.word, before, after });
    if (apply) {
      if (after.word) {
        e.word = after.word;
        for (const k of ['normalized', 'norm', 'wordKey']) if (k in e) e[k] = after.word;
        const mw = STATE.words.find(x => x.id === e.masterWordId);
        if (mw) { mw.word = after.word; for (const k of ['normalized', 'norm', 'wordKey']) if (k in mw) mw[k] = after.word; await DB.put('words', mw); }
      }
      Object.assign(e, after); e.updatedAt = Date.now(); await DB.put('bookentries', e);
    }
  }
  const added = [];
  for (const a of adds) {
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const exists = es.some(e => e.pageNo === a.pageNo && norm(e.word) === norm(a.word));
    if (exists) { added.push({ word: a.word, skipped: 'exists' }); continue; }
    const list = es.filter(e => e.pageNo === a.pageNo).sort((x, y) => x.order - y.order);
    const anchor = list.find(e => norm(e.word) === norm(a.after));
    if (!anchor) { added.push({ word: a.word, skipped: 'no-anchor' }); continue; }
    const idx = list.indexOf(anchor);
    const next = list[idx + 1];
    const order = next ? (anchor.order + next.order) / 2 : anchor.order + 1;
    added.push({ word: a.word, after: a.after, order, anchor: anchor.order, next: next && next.order });
    if (!apply) { es.push({ pageNo: a.pageNo, word: a.word, order, dry: true }); continue; }
    const now = Date.now();
    const e = {
      id: `${B.id}:e:${a.pageNo}:${Math.floor(order)}:${Math.random().toString(36).slice(2, 5)}`,
      bookId: B.id, pageNo: a.pageNo, printedPage: a.printedPage, level: B.level || '专四', order,
      word: a.word, phonetic: a.phonetic, pos: a.pos, meaning: a.meaning, definition: a.definition,
      column: a.column, originalOrder: a.pageNo,
      example: '', exampleTranslation: '', mnemonic: '', derivatives: '', pageType: '', nullFields: [],
      partId: anchor.partId, partTitle: anchor.partTitle, lessonId: anchor.lessonId, lessonTitle: anchor.lessonTitle,
      confidence: 0.95, modelConfidence: 0.95, needsReview: false, confirmed: false,
      provenance: 'page_vision', sourceText: '', ai: false, userEdited: false, createdAt: now, updatedAt: now
    };
    const mw = await TB.mergeEntryToMaster(e, B);
    e.confirmed = true; e.confirmedAt = now; e.confirmedBy = by;
    e.reviewStatus = 'verified'; e.verifiedBy = by; e.verifiedAt = now; e.checkedBy = by; e.checkedAt = now;
    e.reviewAction = 'verified'; e.reviewActionAt = now;
    e.schemaVersion = 2;
    e.review = { mode: 'page_vision', lastAction: 'page_verify', lastActionAt: now, pageVerifiedAt: now, pageVerifiedBy: by, evidence: { pageNo: a.pageNo, image: 'audit/review/p' + String(a.pageNo).padStart(3, '0') + '.jpg' }, reverifyRequired: false };
    const ev = '原图 P' + a.pageNo + ' 逐条对照（整条漏抽，补录）';
    e.contentCompleteness = { word: { state: 'complete', by, at: now, evidence: ev }, phonetic: { state: 'complete', by, at: now, evidence: ev }, pos: { state: 'complete', by, at: now, evidence: ev }, meaning: { state: 'complete', by, at: now, evidence: ev } };
    await DB.put('bookentries', e);
    B.stats = B.stats || {}; B.stats.entries = (B.stats.entries || 0) + 1; B.stats.confirmed = (B.stats.confirmed || 0) + 1;
    await TB.saveBook(B);
    await DB.put('meta', { id: 'addentry:' + now.toString(36), at: now, by, note: 'P' + a.pageNo + ' 整条漏抽，对照原图补录 ' + a.word, entry: e, master: mw && mw.id });
    es.push(e);
  }
  if (apply && added.length) TB.invalidate(B.id);
  let verify = [];
  if (apply) {
    es = await TB.entries(B.id, true);
    for (const pn of pages) {
      const n = es.filter(e => e.pageNo === pn).length;
      if (!n) { verify.push({ pageNo: pn, verified: 0, skipped: 0, empty: true }); continue; }
      verify.push(await p1PageVerify(B, pn, { by }));
    }
    await DB.put('meta', {
      id: 'pagebatch:41:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P406-P408 逐页对照原图：先修正字段，再整页升级 verified；P409-P415 为附录/索引，图上 0 条', pages, fixCount: fixes.length, addCount: added.length, verify
    });
  }
  return { apply: !!apply, pages, fixes, added, verify, by };
}

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg = l.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || l.find(x => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
    const send = (me, pa = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
    const ev = async (x, t = 600000) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4500);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }
    const apply = MODE === 'apply';
    const out = await ev(`(${RUN.toString()})(${JSON.stringify({ fix: FIX, adds: ADDS, pages: PAGES, apply, by: 'assisted_vision' })})`, 600000);
    fs.writeFileSync(`${DIR}/p1-page-batch41-${apply ? 'apply' : 'dry'}-2026-12-13.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, added: out.added, verify: out.verify, detail: out.fixes }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
