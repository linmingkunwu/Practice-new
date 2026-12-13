import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9770, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [356, 357, 358, 359, 360, 361, 362, 363, 364, 365];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  '356|screw': { pos: 'n. / vt.', meaning: 'n. 螺丝(钉) vt. ①用螺丝固定 ②拧' },
  '356|forthcoming': { meaning: '①即将来到的 ②乐于提供消息的' },
  '356|commune': { phonetic: '/ˈkɒmjuːn/; /kəˈmjuːn/', pos: 'n. / vi.', meaning: 'n. ①公社 ②(法国等国家)最小的行政区 vi. 交流思想(感受等)' },
  '356|relay': { pos: 'n. / vt.', meaning: 'n. ①接力赛 ②中继转播 vt. 传送，转述' },
  '356|steep': { pos: 'a. / vt.', meaning: 'a. ①陡的，陡峭的 ②(价格等)过高的 ③急剧的(上升或下降) vt. 浸泡' },
  '356|magic': { pos: 'n. / a.', meaning: 'n. ①魔术 ②魔力 a. 有魔力的' },
  '356|slippery': { meaning: '①滑的 ②狡猾的' },
  '356|temperament': { phonetic: '/ˈtemprəmənt/', meaning: '气质，性格' },
  '357|ritual': { pos: 'n. / a.', meaning: 'n. ①(宗教等的)仪式 ②例行公事 a. 作为仪式一部分的；例行的' },
  '357|vow': { pos: 'n. / vt.', meaning: 'n. 誓言，誓约 vt. 立誓，起誓' },
  '357|inaugurate': { meaning: '①开始 ②为…举行就职典礼 ③为…举行开幕式，为…举行落成仪式' },
  '357|swear': { phonetic: '/sweə/' },
  '357|farewell': { phonetic: '/ˌfeəˈwel/' },
  '358|sheer': { phonetic: '/ʃɪə/', pos: 'a. / ad. / vi.', meaning: 'a. ①完全的 ②陡峭的 ③极薄的，几乎透明的 ad. 陡峭地 vi. 急转向' },
  '358|auxiliary': { phonetic: '/ɔːɡˈzɪljəri/', meaning: '①给予帮助或支持；辅助的 ②作为备用的' },
  '358|naked': { meaning: '①赤身的，裸露的 ②无遮蔽的，赤裸裸的 ③无遮掩的' },
  '358|bald': { meaning: '①秃头的，秃的 ②(织物、轮胎等)磨光的 ③不加修饰的，直截了当的' },
  '358|paddle': { pos: 'n. / v.', meaning: 'n. 桨 v. 用桨划' },
  '358|peddle': { meaning: '叫卖，到处贩卖' },
  '358|pedal': { meaning: 'n. 踏板 vi. 踩踏板 vt. 脚蹬' },
  '359|crumble': { pos: 'vt. / vi.', meaning: 'vt. 把…弄碎 vi. ①粉碎，碎裂 ②崩溃，瓦解' },
  '359|tangle': { pos: 'v. / n.', meaning: 'v. (使)乱作一团 n. ①乱糟糟的一堆 ②复杂的问题(或形势)' },
  '359|detrimen': { word: 'detriment', phonetic: '/ˈdetrɪmənt/' },
  '359|format': { pos: 'n. / vt.', meaning: 'n. 设计；样式 vt. 使格式化' },
  '359|grind': { phonetic: '/ɡraɪnd/', pos: 'vt. / vi. / n.', meaning: 'vt. ①磨碎，碾碎 ②(down)折磨，压迫 vi. 摩擦得吱吱作响 n. 苦差事' },
  '359|desolate': { phonetic: '/ˈdesələt/; /ˈdesəleɪt/', pos: 'a. / vt.', meaning: 'a. ①荒芜的，荒废的 ②孤独的，忧伤的 vt. ①使悲伤孤独 ②使荒芜' },
  '359|prick': { pos: 'v. / n.', meaning: 'v. 刺，刺痛 n. 刺伤，刺痛' },
  '359|thrust': { pos: 'v. / n.', meaning: 'v. ①挤，推 ②(∼at)戳 n. ①戳，刺 ②要点 ③(飞机、火箭等发动机的)推力，驱动力' },
  '360|hustle': { pos: 'vt. / n.', meaning: 'vt. ①催促 ②猛推 n. 忙碌，繁忙' },
  '360|poke': { pos: 'v. / n.', meaning: 'v. ①戳，捅 ②伸出，突出 n. 戳，捅' },
  '360|overlap': { pos: 'v. / n.', meaning: 'v. ①与…部分重叠 ②(与…)部分相同 n. 重叠，重叠的部分' },
  '360|intersect': { meaning: '①横断，横切，贯穿 ②(线等)相交，交叉' },
  '360|interval': { meaning: '①间隔，间距 ②幕间(或工间)休息' },
  '360|sneak': { pos: 'vi. / vt.', meaning: 'vi. 偷偷地走，溜 vt. 偷偷地做(或拿、吃)' },
  '360|hinge': { pos: 'n. / vt.', meaning: 'n. 铰链 vt. 装铰链' },
  '361|toil': { pos: 'n. / vi.', meaning: 'n. 苦工，苦活，长时间的辛苦劳作 vi. ①辛苦工作 ②艰难跋涉' },
  '361|torment': { phonetic: '/ˈtɔːment/; /tɔːˈment/', pos: 'n. / vt.', meaning: 'n. ①痛苦，折磨 ②令人痛苦的人或物 vt. ①使痛苦，使苦恼 ②折磨，烦扰' },
  '361|demolish': { meaning: '①拆毁 ②推翻，驳倒 ③吃完' },
  '361|redeem': { meaning: '①赎回 ②挽救，弥补' },
  '361|bail': { pos: 'n. / vt.', meaning: 'n. 保释金；保释 vt. ①保释某人 ②舀出船中的水' },
  '362|abridge': { phonetic: '/əˈbrɪdʒ/' },
  '362|surmount': { phonetic: '/səˈmaʊnt/', meaning: '①克服，战胜 ②处于或置于…的顶端' },
  '362|harry': { phonetic: '/ˈhæri/', meaning: '①(不断)烦扰，使烦恼 ②侵扰' },
  '362|ferment': { phonetic: '/ˈfɜːmənt/', pos: 'n. / v.', meaning: 'n. 骚乱，动乱 v. ①(使)发酵 ②(使)骚动，煽动' },
  '362|intercept': { phonetic: '/ˌɪntəˈsept/' },
  '362|tangible': { phonetic: '/ˈtændʒəbl/', meaning: '①真实的 ②可触知的' },
  '362|scorch': { pos: 'v. / n.', meaning: 'v. ①烤焦，烧焦 ②使灼伤，使枯萎 n. 烧焦处，焦痕' },
  '362|grill': { pos: 'vt. / n.', meaning: 'vt. ①烧烤 ②拷问 n. 烤架；烤菜；格板' },
  '362|hitch': { pos: 'v. / n.', meaning: 'v. ①钩住，系住 ②搭便车 n. ①暂时的困难 ②向上急拉' }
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
      id: 'pagebatch:36:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P356-P365 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch-auto-${apply ? 'apply' : 'dry'}-2026-12-10.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
