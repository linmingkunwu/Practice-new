import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = (process.env.PORT || 9764), PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const STAMP = process.argv.find(x => x.startsWith('--stamp=')) ? process.argv.find(x => x.startsWith('--stamp=')).split('=')[1] : '2026-12-10';
const PAGES = [346, 347, 348, 349, 350, 351, 352, 353, 354, 355];

/* 第三十五批 P346-P355：逐页对照 2x 原图后确认的修正，只写有原页证据的字段 */
const FIX = {
  /* ---- P346（页首为 P345 bang 的 v.②，已在上批补齐） ---- */
  '346|snap': { pos: 'vi. / n. / a.', meaning: 'vi. ①喀嚓折断 ②猛咬 ③厉声说话 n. ①啪嗒声 ②快照 a. 仓促的' },
  '346|batter': { phonetic: '/ˈbætə/', pos: 'v. / n.', meaning: 'v. 连续猛击 n. 面糊' },
  '346|hurl': { meaning: '①猛投 ②大声叫骂' },
  '346|roar': { pos: 'vi. / vt. / n.', meaning: 'vi. ①吼叫，呼啸 ②轰鸣 vt. 大声喊出 n. 咆哮声；轰鸣声' },
  '346|pump': { pos: 'n. / vt.', meaning: 'n. 泵 vt. (用泵)抽(水)，打气' },
  '346|click': { pos: 'v. / n.', meaning: 'v. ①(使)发出咔哒声 ②点击 n. 咔哒声' },

  /* ---- P347 ---- */
  '347|dye': { pos: 'n. / vt.', meaning: 'n. 染料 vt. 给…染色' },
  '347|surge': { pos: 'vi. / n.', meaning: 'vi. ①(人群等)蜂拥而出 ②(感情等)洋溢，奔放 ③(波涛等)汹涌 n. ①(感情等的)洋溢 ②急剧上升，猛增' },
  '347|plausible': { phonetic: '/ˈplɔːzəbl/' },
  '347|brisk': { meaning: '①轻快的，生气勃勃的 ②兴隆的，繁忙活跃的 ③寒冷而清新的' },
  '347|symmetry': { phonetic: '/ˈsɪmətri/' },
  '347|dash': { pos: 'vi. / vt. / n.', meaning: 'vi. 猛冲 vt. 猛掷，猛撞 n. ①猛冲 ②破折号' },
  '347|lash': { pos: 'v. / n.', meaning: 'v. ①(用绳索等)将…系牢 ②鞭打 ③猛烈抨击 n. ①鞭打；鞭梢 ②睫毛' },
  '347|fling': { pos: 'vt. / n.', meaning: 'vt. ①(用力地)扔，掷 ②使投身 n. 尽情欢乐的一阵' },

  /* ---- P348 ---- */
  '348|compliment': { pos: 'n. / vt.', meaning: 'n. ①赞美(话)，恭维(话) ②[pl.]致意，问候 vt. 赞美' },
  '348|tribute': { meaning: '①颂词，称赞，(表示敬意的)礼物 ②贡品' },
  '348|ample': { meaning: '①足够的 ②宽敞的' },
  '348|formidable': { phonetic: '/ˈfɔːmɪdəbl/', meaning: '①可怕的，令人畏惧的 ②难对付的' },
  '348|erect': { pos: 'a. / vt.', meaning: 'a. 竖直的 vt. ①建造，建立 ②竖立' },
  '348|monument': { meaning: '①纪念碑 ②历史遗迹' },
  '348|mourn': { meaning: '①哀悼 ②感到痛心(或遗憾)' },

  /* ---- P349（Lesson 24 收尾页，4 条 + 下半页空白） ---- */
  '349|miserable': { meaning: '①痛苦的 ②令人难受(或痛苦)的' },
  '349|latent': { phonetic: '/ˈleɪtənt/' },
  '349|gut': { pos: 'n. / a. / vt.', meaning: 'n. ①[pl.]勇气 ②[pl.]内脏，肠线 a. 本能的 vt. ①毁坏(建筑物等的)内部 ②取出内脏' },

  /* ---- P352：Lesson 25 起始页（书眉 347） ---- */
  '352|senior': { phonetic: '/ˈsiːnə/', pos: 'a. / n.', meaning: 'a. ①资格较老的，地位较高的 ②年长的 n. ①较年长者 ②毕业班学生' },

  /* ---- P353 ---- */
  '353|cast': { phonetic: '/kɑːst/', pos: 'vt. / n.', meaning: 'vt. ①投射(光、视线等) ②投，扔 ③丢弃，剔除 ④蜕(皮) ⑤浇铸，铸造 n. ①演员表 ②石膏绷带 ③铸型 ④投，抛' },
  '353|mo(u)ld': { phonetic: '/məʊld/', pos: 'n. / vt.', meaning: 'n. ①霉，霉菌 ②模子，模型，铸模 ③(人的)性格 vt. ①用模子制作，浇铸 ②使形成' },
  '353|turnover': { phonetic: '/tɜːnˌəʊvə/' },
  '353|input': { phonetic: '/ˈɪnpʊt/', pos: 'n. / vt.', meaning: 'n. ①投入 ②输入(信息、程序等) vt. 把…输入计算机' },
  '353|phase': { pos: 'n. / vt.', meaning: 'n. ①阶段；方面 ②(月亮、行星等的)相位 vt. 分阶段实行' },
  '353|sector': { meaning: '①(活动领域的)部门 ②防御地段 ③扇形' },

  /* ---- P354 ---- */
  '354|section': { phonetic: '/ˈsekʃən/' },
  '354|sway': { pos: 'v. / n.', meaning: 'v. ①摇摆 ②使动摇 n. ①摇摆 ②起支配作用的影响' },
  '354|trifle': { phonetic: '/ˈtraɪfl/', pos: 'n. / vi.', meaning: 'n. 琐事 vi. 嘲笑，轻视' },
  '354|fuss': { pos: 'n. / vi.', meaning: 'n. 忙乱，大惊小怪 vi. ①大惊小怪 ②(为小事)烦恼，过于忧虑' },
  '354|spiral': { phonetic: '/ˈspaɪərəl/', pos: 'a. / n. / vi.', meaning: 'a. 螺旋的 n. 螺线，螺旋状的物体 vi. ①盘旋上升(或下降) ②不断急剧上升(或下降)' },

  /* ---- P355 ---- */
  '355|nonsense': { meaning: '①胡说，废话 ②冒失的行动' },
  '355|core': { meaning: '①果心 ②核心' },
  '355|flesh': { pos: 'n. / vt.', meaning: 'n. ①肉，果肉 ②(the ~)肉体 vt. 使…充实(完善)' },
  '355|echo': { pos: 'n. / vi. / vt.', meaning: 'n. 回音，共鸣 vi. 发出回声 vt. 重复，附和' },
  '355|suck': { pos: 'v. / n.', meaning: 'v. ①吸，吮 ②(以强大吸力)吞没 n. 吸，啜' },
  '355|lick': { pos: 'v. / n.', meaning: 'v. ①舔 ②打败 ③(波浪)轻拍 n. ①舔 ②少量' }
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
      if (after.word) {
        e.word = after.word;
        for (const kk of ['normalized', 'norm', 'wordKey']) if (kk in e) e[kk] = after.word;
        const mw = STATE.words.find(x => x.id === e.masterWordId);
        if (mw) { mw.word = after.word; for (const kk of ['normalized', 'norm', 'wordKey']) if (kk in mw) mw[kk] = after.word; await DB.put('words', mw); }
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
      id: 'pagebatch:35:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P346-P355 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch35-${apply ? 'apply' : 'dry'}-${STAMP}.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
