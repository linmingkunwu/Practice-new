import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9702, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [256, 257, 258, 259, 260, 261, 262, 263, 264, 265];

/* 第二十六批 P256-P265：逐页对照 2x 原图后确认的修正，只写有原页证据的字段 */
const FIX = {
  /* P256 = 答案与译文页，0 条 */
  /* P257 — Lesson 18 起始页；页首左栏为 static 之类无，仅 4 条 */
  '257|peak': { pos: 'n. / vi. / a.', meaning: 'n. ①山顶，山峰 ②顶点，顶峰 vi. 达到高峰 a. 最大值的' },
  '257|boast': { pos: 'v. / n.', meaning: 'v. ①夸耀，吹嘘 ②以…而自豪 n. 自吹自擂' },
  /* P258 — 页首左栏为 boast n. 例句续文「boasts.」；上部右侧为 lure 例句续文 */
  '258|exaggerate': { phonetic: '/ɪɡˈzædʒəreɪt/' },
  '258|straightforward': { phonetic: '/ˌstreɪtˈfɔːwəd/' },
  '258|sincere': { phonetic: '/sɪnˈsɪə/' },
  '258|seemingly': { phonetic: '/ˈsiːmɪŋli/' },
  '258|lure': { phonetic: '/ljʊə/', pos: 'vt. / n.', meaning: 'vt. 吸引，诱惑 n. ①吸引力 ②诱饵' },
  '258|prosecute': { phonetic: '/ˈprɒsɪkjuːt/', pos: 'vt. / vi.', meaning: 'vt. ①对…提起公诉，告发 ②继续从事 vi. 告发，起诉' },
  '258|innocent': { phonetic: '/ˈɪnəsənt/' },
  '258|hike': { pos: 'n. / vi. / vt.', meaning: 'n. ①徒步旅行 ②增加 vi. 徒步旅行 vt. 提高' },
  /* P259 — 页首左栏为 hike vt. 例句续文「牛奶已涨价了吗？」 */
  '259|bunch': { phonetic: '/bʌntʃ/', pos: 'n. / vi. / vt.', meaning: 'n. ①一群人(非正式)群，伙 ②一束，一串 vi. 集中 vt. 使成一束' },
  '259|bundle': { phonetic: '/ˈbʌndl/', pos: 'n. / vt.', meaning: 'n. 捆，包，束 vt. 收集，把…归拢' },
  '259|band': { pos: 'n. / vt.', meaning: 'n. ①管乐队 ②一群，一伙 ③带，箍 ④条纹 ⑤波段 vt. 用带绑扎' },
  '259|snatch': { pos: 'vt. / vi. / n.', meaning: 'vt. ①夺，夺走 ②一把抓住 ③抓住机会做，抽空做 vi. (-at)一把抓住 n. 片断' },
  /* P260 — 页首左栏为 snatch vi./n. 续文 */
  '260|grab': { pos: 'vt. / vi. / n.', meaning: 'vt. ①抓取 ②赶紧做 ③抓住(机会) vi. (-at)抓住 n. 抓，夺' },
  '260|grip': { pos: 'n. / v.', meaning: 'n. ①紧握，抓牢 ②掌握，控制 v. ①握紧 ②吸引住…的注意力' },
  '260|digest': { phonetic: '/daɪˈdʒest/ v. /daɪdʒest/ n.', pos: 'v. / n.', meaning: 'v. ①消化 ②吸收，领会 n. 文摘' },
  /* P261 — 页首左栏为 giant 前的 demonstrate ？无；本页 9 条 */
  '261|giant': { pos: 'n. / a.', meaning: 'n. 巨人；才智超群的人 a. 巨大的' },
  '261|frontier': { meaning: '①边境 ②[the ~]边远地区 ③[常 pl.]前沿，新领域' },
  '261|mirror': { pos: 'n. / vt.', meaning: 'n. 镜子 vt. 反映' },
  '261|mature': { pos: 'a. / vi.', meaning: 'a. ①成熟的 ②成年人的 ③深思熟虑的 ④到期的 vi. 变成熟' },
  '261|discipline': { pos: 'n. / vt.', meaning: 'n. ①纪律 ②训练 ③惩罚 ④学科 vt. ①训练 ②惩罚' },
  '261|proposition': { phonetic: '/ˌprɒpəˈzɪʃn/', meaning: '①论点 ②建议，提议 ③命题' },
  '261|demonstrate': { pos: 'vt. / vi.', meaning: 'vt. ①论证 ②说明，示范 ③显示 vi. 举行示威游行' },
  /* P262 — 页首左栏为 demonstrate vi. 例句续文「举行示威游行」 */
  '262|flap': { pos: 'n. / v.', meaning: 'n. ①片状垂悬物 ②飘动 ③慌乱状态 v. ①飘动 ②振翅' },
  '262|flutter': { pos: 'vi. / n.', meaning: 'vi. ①拍翅而飞 ②飘动 ③快速跳动 n. 紧张' },
  '262|wreck': { pos: 'vt. / n.', meaning: 'vt. ①破坏 ②造成…失事 n. ①(失事汽车、飞机等的)残骸 ②精神或身体已垮的人' },
  '262|anchor': { pos: 'n. / v.', meaning: 'n. ①锚 ②给人安全感之物(或人) v. ①抛(锚) ②固定 ③担任主持人' },
  '262|harbo(u)r': { phonetic: '/ˈhɑːbə/', pos: 'n. / vt.', meaning: 'n. 海港，避风港 vt. ①窝藏 ②心怀(怨恨等)' },
  '262|chase': { pos: 'vt. / n.', meaning: 'vt. ①追逐 ②追求 n. 追捕，追求' },
  /* P263 — 页首左为 chase n. 续文；右上为 captive n. 续文「俘虏」 */
  '263|pirate': { phonetic: '/ˈpaɪrət/', pos: 'n. / vt.', meaning: 'n. ①非法盗印者 ②海盗 vt. 盗用，非法盗印' },
  '263|flee': { pos: 'vi. / vt.', meaning: 'vi. 逃走 vt. 避开' },
  '263|captive': { pos: 'a. / n.', meaning: 'a. 被捕获的 n. 俘虏' },
  '263|ban': { pos: 'vt. / n.', meaning: 'vt. 禁止；取缔 n. 禁令' },
  '263|bribe': { pos: 'vt. / n.', meaning: 'vt. 贿赂 n. 贿赂' },
  '263|cargo': { phonetic: '/ˈkɑːɡəʊ/' },
  '263|cabin': { meaning: '①小木屋 ②机舱' },
  '263|unload': { pos: 'vt. / vi.', meaning: 'vt. ①卸(货) ②退出(枪的)子弹 vi. 卸货' },
  /* P264 — 页首左为 unload vi. 续文「卸货」 */
  '264|collapse': { pos: 'vi. / n.', meaning: 'vi. ①倒塌 ②崩溃，垮掉 n. 倒塌；崩溃' },
  '264|soar': { meaning: '①猛增 ②高飞，升腾 ③(情绪、期望等)高涨 ④高耸，屹立' },
  '264|slack': { pos: 'a. / n. / vi.', meaning: 'a. ①马虎的 ②萧条的，清淡的 ③松(弛)的 n. ①松弛部分 ②[pl.]宽松裤 vi. 懈怠' },
  /* P265 — 本批末页；gamble ②留待 P266 页首，已按 P266 原图补齐 */
  '265|annual': { phonetic: '/ˈænjuəl/', pos: 'a. / n.', meaning: 'a. 每年的 n. ①年报 ②一年生的植物' },
  '265|anniversary': { phonetic: '/ˌænɪˈvɜːsəri/' },
  '265|scale': { pos: 'n. / vi.', meaning: 'n. ①规模，程度，范围 ②等级，级别 ③[pl.]天平 ④比例(尺) ⑤刻度；鳞 vi. 攀登' },
  '265|gamble': { pos: 'v. / n.', meaning: 'v. ①(-on)赌博，赌 ②冒险 n. ①赌博 ②投机，冒险' }
};

async function RUN(payload) {
  const { fix, pages, apply, by } = payload;
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const fixes = [];
  for (const e of es) {
    const k = e.pageNo + '|' + String(e.word || '').toLowerCase();
    const f = fix[k]; if (!f) continue;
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
  let verify = [];
  if (apply) {
    for (const pn of pages) {
      const n = es.filter(e => e.pageNo === pn).length;
      if (!n) { verify.push({ pageNo: pn, verified: 0, skipped: 0, empty: true }); continue; }
      verify.push(await p1PageVerify(B, pn, { by }));
    }
    await DB.put('meta', {
      id: 'pagebatch:26:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P256-P265 逐页对照原图：先修正字段，再整页升级 verified', pages,
      fixCount: fixes.length, verify
    });
  }
  return { apply: !!apply, pages, fixes, verify, by };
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
    const out = await ev(`(${RUN.toString()})(${JSON.stringify({ fix: FIX, pages: PAGES, apply, by: 'assisted_vision' })})`, 600000);
    fs.writeFileSync(`${DIR}/p1-page-batch26-${apply ? 'apply' : 'dry'}-2026-12-07.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
