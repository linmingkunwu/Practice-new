import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9790, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [376, 377, 378, 379, 380, 381, 382, 383, 384, 385];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  /* P376 */
  '376|skyrocket': { phonetic: '/ˈskaɪˌrɒkɪt/' },
  '376|tan': { pos: 'vt. / vi. / n.', meaning: 'vt. ①使晒成棕褐色 ②硝制(皮革) vi. 晒成棕褐色 n. 棕褐色' },
  '376|streak': { pos: 'n. / vt. / vi.', meaning: 'n. ①条纹 ②特质，性情 vt. 在…上加条纹 vi. 飞跑，疾驶' },
  '376|grit': { pos: 'n. / vt.', meaning: 'n. ①砂粒 ②坚毅，勇气 vt. ①咬紧牙关 ②不畏困难，下定决心' },
  '376|rehabilitate': { phonetic: '/ˌriːhəˈbɪlɪteɪt/' },
  '376|slate': { pos: 'n. / vt.', meaning: 'n. ①石板(瓦) ②(言行等的)记录，记载 vt. ①提名…为候选人 ②抨击' },
  /* P379 Lesson 27 认知词汇 */
  '379|intercourse': { phonetic: '/ˈɪntəkɔːs/' },
  '379|banquet': { pos: 'n. / vi. / vt.', meaning: 'n. 宴会 vi. 参加宴会 vt. 宴请' },
  '379|carnival': { phonetic: '/ˈkɑːnɪvəl/' },
  '379|midway': { phonetic: '/ˌmɪdˈweɪ/' },
  '379|halfway': { phonetic: '/ˌhɑːfˈweɪ/' },
  '379|far-off': { phonetic: '/ˌfɑːˈrɒf/' },
  '379|intercontinental': { phonetic: '/ˌɪntəˌkɒntɪˈnentəl/' },
  '379|landmark': { phonetic: '/ˈlændmɑːk/' },
  '379|watershed': { phonetic: '/ˈwɔːtəʃed/' },
  '379|fore': { phonetic: '/fɔː/' },
  '379|foregoing': { phonetic: '/fɔːˈɡəʊɪŋ/' },
  '379|downward': { phonetic: '/ˈdaʊnwəd/' },
  '379|forth': { phonetic: '/fɔːθ/' },
  '379|whereabouts': { phonetic: '/ˌweərəˈbaʊts/' },
  '379|hind': { phonetic: '/haɪnd/' },
  '379|squarely': { phonetic: '/ˈskweəli/' },
  '379|head-on': { phonetic: '/ˌhedˈɒn/' },
  '379|prehistoric': { phonetic: '/ˌpriːhɪˈstɒrɪk/' },
  '379|medieval': { phonetic: '/ˌmediˈiːvəl/' },
  '379|hitherto': { phonetic: '/ˌhɪðəˈtuː/' },
  '379|closure': { phonetic: '/ˈkləʊʒə/' },
  '379|tornado': { phonetic: '/tɔːˈneɪdəʊ/' },
  /* P380 */
  '380|ski': { pos: 'v. / n.', meaning: 'v. 滑雪 n. 雪橇' },
  '380|antarctic': { phonetic: '/æntˈɑːktɪk/' },
  '380|minus': { pos: 'prep. / a.', meaning: 'prep. 减去；零下 a. 负的，零下的；劣于…的' },
  '380|glacier': { phonetic: '/ˈɡlæsjə/' },
  '380|volcano': { phonetic: '/vɒlˈkeɪnəʊ/' },
  '380|sunburn': { pos: 'n. / v.', meaning: 'n. 日炙，晒斑 v. (使)晒黑' },
  '380|downfall': { phonetic: '/ˈdaʊnfɔːl/' },
  '380|downpour': { phonetic: '/ˈdaʊnpɔː/' },
  '380|breeze': { pos: 'n. / v.', meaning: 'n. 微风 v. 吹微风' },
  '380|constellation': { phonetic: '/ˌkɒnstəˈleɪʃən/' },
  '380|jupiter': { phonetic: '/ˈdʒuːpɪtə/' },
  '380|saturn': { phonetic: '/ˈsætən/' },
  '380|sundial': { phonetic: '/ˈsʌndaɪəl/' },
  '380|cosmos': { phonetic: '/ˈkɒzmɒs/' },
  '380|solar': { phonetic: '/ˈsəʊlə/' },
  '380|equator': { phonetic: '/ɪˈkweɪtə/' },
  '380|hinterland': { phonetic: '/ˈhɪntəlænd/' },
  '380|sterile': { phonetic: '/ˈsteraɪl/' },
  '380|sterility': { phonetic: '/stəˈrɪlətɪ/' },
  '380|turf': { pos: 'n. / vt.', meaning: 'n. 草皮；跑马场；地盘 vt. 用草皮铺(地)；赶走(人)' },
  '380|ford': { pos: 'n. / v.', meaning: 'n. 浅滩 v. 涉水' },
  '380|offshore': { phonetic: '/ˌɒfˈʃɔː/' },
  /* P381 */
  '381|high-tech': { phonetic: '/ˌhaɪˈtek/' },
  '381|stereo': { phonetic: '/ˈsterɪəʊ/' },
  '381|modem': { phonetic: '/ˈməʊdəm/' },
  /* P382 */
  '382|newborn': { meaning: '新生的' },
  '382|renaissance': { phonetic: '/rɪˈneɪsəns/' },
  '382|phonetic': { phonetic: '/fəʊˈnetɪk/' },
  '382|intonation': { phonetic: '/ˌɪntəʊˈneɪʃən/' },
  /* P383 */
  '383|quiz': { pos: 'n. / vt.', meaning: 'n. 测验；答问比赛 vt. 对…测验' },
  '383|sophomore': { phonetic: '/ˈsɒfəmɔː/' },
  '383|collegiate': { pos: 'a. / n.', meaning: 'a. 学院的 n. 高等学校学生' },
  '383|geographical': { word: 'geographic(al)' },
  '383|booklet': { phonetic: '/ˈbʊklət/' },
  '383|brochure': { phonetic: '/ˈbrəʊʃʊə/' },
  '383|xerox': { pos: 'n. / v.', meaning: 'n. 静电复印 v. 用静电复印法复印' },
  '383|photocopy': { pos: 'n. / v.', meaning: 'n. 影印(本) v. 影印' },
  '383|pictorial': { pos: 'a. / n.', meaning: 'a. 以图片表示的 n. 画刊' },
  '383|graphic': { pos: 'a. / n.', meaning: 'a. 生动的；图解的；书写的 n. [~s]图形显示' },
  '383|italic': { pos: 'a. / n.', meaning: 'a. 斜体的 n. [~s]印刷的斜体字母' },
  '383|quarterly': { pos: 'a. / ad. / n.', meaning: 'a./ad. 每季的(地) n. 季刊' },
  '383|subtitle': { meaning: '副标题；[pl.]字幕' },
  '383|encyclopedia': { word: 'encyclop(a)edia', phonetic: '/enˌsaɪkləʊˈpiːdjə/' },
  '383|alphabetical': { word: 'alphabetic(al)' },
  '383|affix': { pos: 'v. / n.', phonetic: '/əˈfɪks/ v.；/ˈæfɪks/ n.', meaning: 'v. 使固定；贴上 n. 词缀' },
  '383|consonant': { pos: 'n. / a.', meaning: 'n. 辅音(字母) a. 一致的，和谐的' },
  '383|superlative': { phonetic: '/sjuːˈpɜːlətɪv/', pos: 'a. / n.', meaning: 'a./n. (语法)最高级(的) a. 最佳的' },
  /* P384 */
  '384|punctuation': { phonetic: '/ˌpʌŋktjuˈeɪʃən/' },
  '384|parenthesis': { meaning: '[常pl.]圆括号；插入语' },
  '384|antecedent': { pos: 'a. / n.', meaning: 'a. 先前的 n. 前例，前事' },
  '384|demerit': { phonetic: '/diːˈmerɪt/' },
  '384|fluff': { pos: 'n. / v.', meaning: 'n. 绒毛；失误 v. 抖松；把…弄错' },
  '384|butt': { pos: 'v. / n.', meaning: 'v. 以头冲撞 n. 笑柄；东西的一端；烟蒂' },
  '384|differential': { pos: 'a. / n.', meaning: 'a. 差别的；独特的 n. 差异；差额' },
  '384|relativity': { phonetic: '/ˌreləˈtɪvəti/' },
  '384|tortuous': { phonetic: '/ˈtɔːtjuəs/' },
  /* P385 */
  '385|heroine': { phonetic: '/ˈherəʊɪn/' },
  '385|valiant': { phonetic: '/ˈvæljənt/' },
  '385|maltreat': { phonetic: '/ˌmælˈtriːt/' },
  '385|barbarian': { pos: 'n. / a.', meaning: 'n. 野蛮人 a. 野蛮的，残暴的' }
};

/* 整条漏抽，按原页补录；after 为原页上一条，用于插回位序 */
const ADDS = [
  { pageNo: 383, printedPage: 378, word: 'précis', after: 'foreword', phonetic: '/ˈpreɪsiː/', pos: 'n. / vt.', meaning: 'n. 摘要，梗概 vt. 做摘要', definition: 'a short piece of writing that gives the main ideas of a longer piece 摘要，梗概', column: 'right' },
  { pageNo: 384, printedPage: 379, word: 'cliché', after: 'paraphrase', phonetic: '/ˈkliːʃeɪ/', pos: 'n.', meaning: '陈词滥调', definition: 'an idea or phrase that has been used so much that it is not effective 陈词滥调', column: 'left' },
  { pageNo: 385, printedPage: 380, word: 'snobbery', after: 'snob', phonetic: '/ˈsnɒbəri/', pos: 'n.', meaning: '势利(言行)', definition: 'behaviour or attitude of a snob 势利(言行)', column: 'right' }
];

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
      /* 词头拼写修正：词条与主档一起改，避免主档残留错拼 */
      if (after.word) {
        e.word = after.word;
        for (const k of ['normalized', 'norm', 'wordKey']) if (k in e) e[k] = after.word;
        const mw = STATE.words.find(x => x.id === e.masterWordId);
        if (mw) { mw.word = after.word; for (const k of ['normalized', 'norm', 'wordKey']) if (k in mw) mw[k] = after.word; await DB.put('words', mw); }
      }
      Object.assign(e, after); e.updatedAt = Date.now(); await DB.put('bookentries', e);
    }
  }
  /* 补录漏抽条目 */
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
    if (!apply) continue;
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
      id: 'pagebatch:38:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P376-P385 逐页对照原图：先修正字段 + 补录漏抽，再整页升级 verified', pages, fixCount: fixes.length, addCount: added.length, verify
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
    fs.writeFileSync(`${DIR}/p1-page-batch38-${apply ? 'apply' : 'dry'}-2026-12-12.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, added: out.added, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
