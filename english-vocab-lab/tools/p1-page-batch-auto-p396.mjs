import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9801, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [396, 397, 398, 399, 400, 401, 402, 403, 404, 405];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  /* --- P396 --- */
  '396|cucumber': { phonetic: '/ˈkjuːkʌmbə/' },
  '396|ginger': { phonetic: '/ˈdʒɪndʒə/' },
  '396|savo(u)r': { phonetic: '/ˈseɪvə/', pos: 'n. / v.', meaning: 'n. 味道;趣味 v. 品尝;有某种迹象或痕迹' },
  '396|acid': { pos: 'a. / n.', meaning: 'a. 酸的;尖刻的 n. 酸' },
  '396|dairy': { pos: 'n. / a.', meaning: 'n. 乳品店;牛奶场 a. 乳品的' },
  '396|yog(h)urt': { phonetic: '/ˈjɒɡət/' },
  '396|margarine': { phonetic: '/ˌmɑːdʒəˈriːn/' },
  '396|champagne': { phonetic: '/ʃæmˈpeɪn/' },
  '396|cocktail': { pos: 'n. / a.', meaning: 'n. 鸡尾酒;开胃食品 a. 鸡尾酒的' },
  '396|vintage': { pos: 'n. / a.', meaning: 'n. 酒酿造的年份 a. (葡萄酒)上等的' },
  '396|mixer': { phonetic: '/ˈmɪksə/' },
  '396|lemonade': { phonetic: '/ˌleməˈneɪd/' },
  '396|marmalade': { phonetic: '/ˈmɑːməleɪd/' },
  '396|ketchup': { phonetic: '/ˈketʃəp/' },
  '396|pulp': { pos: 'n. / v.', meaning: 'n. 肉质;纸浆;低级书刊 v. 使成浆状' },
  '396|stew': { pos: 'v. / n.', meaning: 'v. 炖,焖 n. 炖肉菜;忧虑' },
  '396|curry': { pos: 'n. / vt.', meaning: 'n. 咖喱食品 vt. 用咖喱粉烹调' },
  '396|sausage': { phonetic: '/ˈsɒsɪdʒ/' },
  '396|sardine': { phonetic: '/sɑːˈdiːn/' },
  '396|herring': { phonetic: '/ˈherɪŋ/' },
  '396|spear': { phonetic: '/spɪə/' },
  '396|trawl': { phonetic: '/trɔːl/', pos: 'n. / v.', meaning: 'n. 拖网;排钩 v. 用拖网捕鱼' },
  '396|aquarium': { phonetic: '/əˈkweəriəm/' },

  /* --- P397 --- */
  '397|scalar': { phonetic: '/ˈskeɪlə/' },
  '397|acre': { phonetic: '/ˈeɪkə/' },
  '397|horsepower': { phonetic: '/ˈhɔːspaʊə/' },
  '397|hectare': { phonetic: '/ˈhektɑː/' },
  '397|tonnage': { phonetic: '/ˈtʌnɪdʒ/' },
  '397|fathom': { pos: 'n. / v.' },
  '397|thermal': { pos: 'a. / n.', meaning: 'a. 热(量)的;温暖的;保暖的 n. 热气流' },
  '397|thermometer': { phonetic: '/θəˈmɒmɪtə/' },
  '397|denominator': { phonetic: '/dɪˈnɒmɪneɪtə/' },
  '397|numeral': { pos: 'n. / a.' },
  '397|decimal': { pos: 'n. / a.' },
  '397|cylinder': { phonetic: '/ˈsɪlɪndə/' },
  '397|linear': { phonetic: '/ˈlɪnɪə/' },
  '397|arc': { phonetic: '/ɑːk/' },
  '397|diameter': { phonetic: '/daɪˈæmɪtə/' },
  '397|angular': { phonetic: '/ˈæŋɡjʊlə/' },
  '397|barometre/-ter': { phonetic: '/bəˈrɒmɪtə/' },
  '397|ammeter': { phonetic: '/ˈæmɪtə/' },
  '397|ampere': { phonetic: '/ˈæmpeə/' },

  /* --- P398 --- */
  '398|loop': { pos: 'n. / v.', meaning: 'n. 圈，环 v. （使）成圈' },
  '398|bass': { pos: 'n. / a.', meaning: 'n. 男低音；低音乐器；低音大提琴 a. （男）低音的' },
  '398|accordion': { phonetic: '/əˈkɔːdiən/' },
  '398|trombone': { phonetic: '/trɒmˈbəʊn/' },
  '398|fl(au)tist': { word: 'fl(a)utist' },
  '398|victor': { phonetic: '/ˈvɪktə/' },
  '398|runner-up': { phonetic: '/ˈrʌnərʌp/' },
  '398|badminton': { phonetic: '/ˈbædmɪntən/' },
  '398|karate': { phonetic: '/kəˈrɑːtɪ/' },
  '398|surf': { pos: 'n. / v.', meaning: 'n. 拍岸浪花 v. 冲浪' },
  '398|grand prix': { phonetic: '/ˌɡrɒnˈpriː/' },
  '398|kung fu': { phonetic: '/ˌkʊŋˈfuː/' },
  '398|racecourse': { phonetic: '/ˈreɪskɔːs/' },
  '398|hide-and-seek': { phonetic: '/ˌhaɪdənˈsiːk/' },
  '398|tally': { pos: 'n. / v.', meaning: 'n. 计分；标签 v. （数量等）一致' },
  '398|pastime': { phonetic: '/ˈpɑːstaɪm/' },
  '398|saunter': { phonetic: '/ˈsɔːntə/' },
  '398|waltz': { pos: 'n. / v.', meaning: 'n. 华尔兹 v. 跳华尔兹舞' },
  '398|massage': { phonetic: '/ˈmæsɑːʒ/' },

  /* --- P399 --- */
  '399|copper': { phonetic: '/ˈkɒpə/' },
  '399|alumin(i)um': { phonetic: '/əˈljuːmɪnəm/' },
  '399|hardware': { phonetic: '/ˈhɑːdweə/' },
  '399|ore': { phonetic: '/ɔː/' },
  '399|sulphur': { phonetic: '/ˈsʌlfə/' },
  '399|ammonia': { phonetic: '/əˈməʊnjə/' },
  '399|electron': { phonetic: '/ɪˈlektrɒn/' },
  '399|insulator': { phonetic: '/ˈɪnsjʊleɪtə/' },
  '399|splinter': { pos: 'n. / v.', meaning: 'n. 尖片,碎片 v. (使)裂成碎片;(使)分裂' },
  '399|asphalt': { phonetic: '/ˈæsfælt/' },
  '399|layer': { phonetic: '/ˈleɪə/' },
  '399|porcelain': { phonetic: '/ˈpɔːsəlɪn/' },
  '399|stoneware': { phonetic: '/ˈstəʊnweə/' },
  '399|ceramic': { phonetic: '/sɪˈræmɪk/' },
  '399|enamel': { pos: 'n. / vt.', meaning: 'n. 搪瓷,瓷釉 vt. 涂搪瓷于' },
  '399|wax': { pos: 'n. / vi.', meaning: 'n. 蜡 vi. 给…上蜡' },
  '399|fluid': { pos: 'a. / n.', meaning: 'a. 流动的,液体的;易变的 n. 液体,流质' },
  '399|kerosene/-ine': { phonetic: '/ˈkerəsiːn/' },
  '399|cement': { phonetic: '/sɪˈment/' },
  '399|aperture': { phonetic: '/ˈæpətjʊə/' },
  '399|gutter': { phonetic: '/ˈɡʌtə/' },
  '399|cellular': { phonetic: '/ˈseljʊlə/', meaning: '多孔的;细胞质的' },
  '399|tar': { pos: 'n. / vt.', meaning: 'n. 柏油 vt. 以沥青铺路' },

  /* --- P400 --- */
  '400|planter': { phonetic: '/ˈplɑːntə/' },
  '400|thoroughbred': { phonetic: '/ˈθʌrəbred/' },
  '400|evergreen': { pos: 'a. / n.', meaning: 'a. 常绿的 n. 常绿树' },
  '400|vineyard': { phonetic: '/ˈvɪnjɑːd/' },
  '400|orchard': { phonetic: '/ˈɔːtʃəd/' },
  '400|fodder': { phonetic: '/ˈfɒdə/' },
  '400|bale': { pos: 'n. / vt.', meaning: 'n. 包,捆 vt. 把…打包' },
  '400|mow': { phonetic: '/məʊ/' },
  '400|timber': { phonetic: '/ˈtɪmbə/' },
  '400|bud': { pos: 'n. / vi.', meaning: 'n. 叶芽,花蕾 vi. 发芽' },
  '400|bouquet': { phonetic: '/buˈkeɪ/' },
  '400|persimmon': { phonetic: '/pɜːˈsɪmən/' },
  '400|conifer': { phonetic: '/ˈkɒnɪfə/' },
  '400|vet': { pos: 'n. / vt.', meaning: 'n. 兽医 vt. 诊疗(动物);详细调查' },
  '400|veterinary': { phonetic: '/ˈvetərɪnəri/' },
  '400|lark': { phonetic: '/lɑːk/', pos: 'n. / vi.', meaning: 'n. 云雀;戏耍 vi. 嬉戏' },

  /* --- P401 --- */
  '401|nightingale': { phonetic: '/ˈnaɪtɪŋɡeɪl/' },
  '401|crow': { pos: 'n. / vi.' },
  '401|peck': { pos: 'v. / n.' },
  '401|paw': { pos: 'n. / v.' },
  '401|plume': { pos: 'n. / vt.' },
  '401|gallop': { pos: 'n. / v.' },
  '401|ram': { pos: 'n. / v.' },
  '401|fleece': { pos: 'n. / vt.' },
  '401|canine': { pos: 'a. / n.' },
  '401|hound': { pos: 'n. / v.' },
  '401|rattlesnake': { phonetic: '/ˈrætlsneɪk/' },
  '401|reptile': { phonetic: '/ˈreptaɪl/' },
  '401|hum': { pos: 'v. / n.' },
  '401|caterpillar': { meaning: '(蝴蝶等的)幼虫;拖拉机的履带' },

  /* --- P402 --- */
  '402|worm': { pos: 'n. / v.', meaning: 'n. 虫;可怜虫,可鄙的人 v. 蠕动' },
  '402|antibiotic': { pos: 'n. / a.', meaning: 'n. 抗生素 a. 抗菌的' },
  '402|antiseptic': { pos: 'a. / n.', meaning: 'a. 抗菌的,防腐的 n. 抗菌素,防腐剂' },
  '402|syringe': { pos: 'n. / vt.', meaning: 'n. 注射器 vt. 用注水器清洗' },
  '402|cockroach': { phonetic: '/ˈkɒkrəʊtʃ/' },
  '402|grasshopper': { phonetic: '/ˈɡrɑːshɒpə/' },
  '402|tumour': { phonetic: '/ˈtjuːmə/' },
  '402|blister': { phonetic: '/ˈblɪstə/' },
  '402|painkiller': { phonetic: '/ˈpeɪnkɪlə/' },
  '402|narcotic': { phonetic: '/nɑːˈkɒtɪk/' },
  '402|physiology': { phonetic: '/ˌfɪzɪˈɒlədʒi/' },

  /* --- P403 --- */
  '403|violet': { pos: 'n. / a.', meaning: 'n. 紫罗兰 a. 紫色的' },
  '403|purple': { pos: 'n. / a.', meaning: 'n. 紫色 a. 紫色的' },
  '403|scarlet': { phonetic: '/ˈskɑːlɪt/' },
  '403|silvery': { phonetic: '/ˈsɪlvəri/' },
  '403|crimson': { pos: 'n. / a. / v.', meaning: 'n./a. 深红(色的) v. (使)变绯红色' },
  '403|ivory': { pos: 'n. / a.', meaning: 'n. 象牙;象牙色 a. 象牙制的;象牙色的' },
  '403|aborigine': { phonetic: '/ˌæbəˈrɪdʒəni/' },
  '403|aboriginal': { phonetic: '/ˌæbəˈrɪdʒənl/' },
  '403|czar': { phonetic: '/zɑː/' },
  '403|forefather': { phonetic: '/ˈfɔːfɑːðə/' },
  '403|surname': { phonetic: '/ˈsɜːneɪm/' },
  '403|forename': { phonetic: '/ˈfɔːneɪm/' },
  '403|rustic': { meaning: '有乡村风味的;粗野的;用粗糙的木材制作的;乡巴佬' },
  '403|firstborn': { pos: 'a. / n.', meaning: 'a. 最先出生的 n. 长子,长女' },
  '403|shit': { pos: 'n. / int.', meaning: 'n. 讨厌的家伙;粪便 int. 胡说! 去你的!' },
  '403|virgin': { pos: 'n. / a.', meaning: 'n. 处女 a. 处女的;未开发的;首次的' },
  '403|spinster': { phonetic: '/ˈspɪnstə/' },
  '403|eccentric': { pos: 'a. / n.', meaning: 'a. 古怪的 n. 古怪的人' },
  '403|lunatic': { pos: 'n. / a.', meaning: 'n. 疯子;极愚蠢的人 a. 疯的;极愚蠢的' },

  /* --- P404 --- */
  '404|orphanage': { phonetic: '/ˈɔːfənɪdʒ/' },
  '404|protestant': { phonetic: '/ˈprɒtɪstənt/' },
  '404|christianity': { phonetic: '/ˌkrɪstɪˈænəti/' },
  '404|baptize': { phonetic: '/bæpˈtaɪz/' },

  /* --- P405 --- */
  '405|ghost': { phonetic: '/ɡəʊst/' },
  '405|deceased': { pos: 'a. / n.', meaning: 'a. 去世的 n. 死者' },
  '405|deathly': { pos: 'a. / ad.', meaning: 'a. 死一般的 ad. 死一般地;极其' },
  '405|scalp': { pos: 'n. / v.', meaning: 'n. 头皮 v. 剥下…头皮' },
  '405|forehead': { phonetic: '/ˈfɒrɪd/' },
  '405|eye-opener': { phonetic: '/ˈaɪəʊpənə/' },
  '405|backbone': { phonetic: '/ˈbækbəʊn/' },
  '405|grimace': { phonetic: '/ɡrɪˈmeɪs/' }
};

/* 本批逐页条数与图上一致，无整条漏抽 */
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
      id: 'pagebatch:40:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P396-P405 逐页对照原图：先修正字段（+补录漏抽），再整页升级 verified', pages, fixCount: fixes.length, addCount: added.length, verify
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
    fs.writeFileSync(`${DIR}/p1-page-batch40-${apply ? 'apply' : 'dry'}-2026-12-13.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, added: out.added, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
