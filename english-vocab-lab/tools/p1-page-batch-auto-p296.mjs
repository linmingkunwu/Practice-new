import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9716, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [296, 297, 298, 299, 300, 301, 302, 303, 304, 305];

/* 第三十批 P296-P305：逐页对照 2x 原图后确认的修正，只写有原页证据的字段 */
const FIX = {
  /* P297 — Lesson 21 起始页（书眉 292） */
  '297|threshold': { meaning: '①门槛 ②开端' },
  /* 原页 n. 音标 /ˈrezjuːmeɪ/，库内丢了词尾 eɪ；n. ①② 整段缺 */
  '297|resume': { phonetic: '/rɪˈzjuːm/; /ˈrezjuːmeɪ/', meaning: 'v. 重新开始，恢复 n. ①摘要 ②简历' },
  '297|log': { pos: 'n. / vt.', meaning: 'n. ①原木 ②航海(或飞行)日志 vt. 正式记录' },
  /* 跨页：embark 的 vi.② 在 P298 页首 */
  '297|embark': { meaning: '①上船(或飞机、汽车等) ②开始工作' },

  /* P298（书眉 293） */
  '298|exile': { pos: 'n. / vt.', meaning: 'n. 流放；被流放者 vt. 流放' },
  '298|shuttle': { pos: 'n. / vi. / vt.', meaning: 'n. ①短程穿梭运行的飞机 ②航天飞机 ③(织机的)梭子 vi. 穿梭般来回 vt. 短程穿梭运送' },
  '298|commute': { pos: 'vi. / vt. / n.', meaning: 'vi. 通勤，经常乘车往返于两地 vt. ①减(刑) ②折合 n. 上下班交通' },
  '298|salvage': { pos: 'n. / vt.', meaning: 'n. 营救，抢救，救援 vt. 救助，营救' },
  '298|prey': { pos: 'n. / vi.', meaning: 'n. ①捕获物 ②受害者 vi. ①(~on)捕食 ②折磨' },
  /* 跨页：panic 的 v. 段在 P299 页首 */
  '298|panic': { pos: 'n. / v.', meaning: 'n. 恐慌 v. (使)恐慌' },

  /* P299（书眉 294） */
  '299|classic': { pos: 'a. / n.', meaning: 'a. ①最优秀的 ②典型的 ③传统式样的 n. ①文学名著 ②优秀的典范 ③[pl.]古典文学' },
  /* 原页 /ˈklæsɪfaɪ/，库内误作 aː */
  '299|classify': { phonetic: '/ˈklæsɪfaɪ/' },
  '299|source': { meaning: '①发源地，(源)泉 ②来源 ③根源 ④出处' },
  '299|bait': { pos: 'n. / vt.', meaning: 'n. ①饵 ②诱惑物 vt. ①装饵于 ②故意激怒' },
  '299|summon': { meaning: '①召唤，传唤 ②鼓起(勇气)，振作(精神) ③召集，召开' },

  /* P300（书眉 295） */
  '300|testimony': { phonetic: '/ˈtestɪməni/', meaning: '①证词 ②证据，证明' },
  '300|exert': { meaning: '①尽(力)，努力 ②运用，施加(压力等)' },
  '300|assault': { pos: 'vt. / n.', meaning: 'vt. 猛烈地攻击 n. 攻击' },
  '300|escort': { meaning: 'n. 护卫者 vt. 护送' },
  '300|parade': { meaning: 'n. 游行，检阅 v. 列队行进，游行' },
  '300|troop': { pos: 'n. / vi.', meaning: 'n. ①[常pl.]军队 ②一群，一队 vi. 成群结队而行' },
  '300|inward': { meaning: 'a. 向内的；内心的 ad. [-(s)]向内' },
  '300|parallel': { meaning: 'n. ①相似处 ②平行线 a. ①平行的；并列的 ②类似的 vt. 与…相似，与…相当，比得上' },
  /* 跨页：paralyze 的 vt.①②③ 在 P301 页首 */
  '300|paralyze/-yse': { pos: 'vt.', meaning: '①使瘫痪 ②使失去作用 ③使惊呆' },

  /* P301（书眉 296） */
  '301|grope': { pos: 'vi. / vt.', meaning: 'vi. ①(~for, around)暗中摸索 ②(~for)探索，搜寻 vt. 摸索' },
  '301|limp': { pos: 'a. / vi. / n.', meaning: 'a. ①软弱的，无生气的 ②软的 vi. 蹒跚 n. 跛行' },
  '301|mute': { pos: 'a. / vt.', meaning: 'a. ①缄默的 ②哑的 ③(字母)不发音的 vt. 消除(声音)' },
  '301|cripple': { phonetic: '/ˈkrɪpl/' },
  '301|handicap': { pos: 'n. / vt.', meaning: 'n. ①缺陷 ②障碍 vt. 妨碍' },
  '301|lame': { meaning: '①瘸的 ②站不住脚的' },
  '301|wretched': { meaning: '①极不愉快的，可怜的 ②令人苦恼的，讨厌的 ③拙劣的' },
  /* 跨页：remedy 的 n.②、vt.①② 在 P302 页首 */
  '301|remedy': { pos: 'n. / vt.', meaning: 'n. ①补救办法 ②药品，治疗法 vt. ①补救 ②医治，治疗' },

  /* P302（书眉 297） */
  '302|compartment': { meaning: '卧车包房，隔间；分隔的空间' },
  '302|nasty': { meaning: '①令人讨厌的 ②难弄的 ③严重的 ④下流的' },
  '302|horror': { meaning: '①震惊 ②憎恶 ③令人恐怖的事物(或人)' },
  '302|skeleton': { meaning: '①骨骼 ②框架，梗概' },
  '302|expectation': { meaning: '①期待，预期 ②[pl.]前程' },
  '302|oppress': { meaning: '①压迫 ②使(心情等)沉重' },
  '302|breed': { pos: 'n. / vi. / vt.', meaning: 'n. 种，品种 vi. 繁殖，产仔 vt. ①饲养，繁殖 ②养育，培育 ③酿成' },

  /* P303（书眉 298） — ②原为英文 gloss 直译「在聚会…交谈」，原页作「相交往」 */
  '303|mingle': { meaning: '①(使)混合 ②相交往' },
  '303|murmur': { pos: 'v. / n.', meaning: 'v. ①小声说 ②小声抱怨 ③发出连续而低沉的声音 n. 小声说；小声抱怨；发出连续而低沉的声音' },
  '303|stitch': { pos: 'n. / vt.', meaning: 'n. ①一针；缝法 ②(肋部的)突然剧痛 vt. 缝' },
  '303|paste': { pos: 'n. / vt.', meaning: 'n. 糊，浆糊 vt. 粘' },
  '303|amuse': { meaning: '①逗乐 ②给…提供娱乐' },
  /* 原页词头 neighbor(u)rhood，库内括号位置错成 neighbor(ou)hood */
  '303|neighbor(ou)hood': { word: 'neighbor(u)rhood' },
  '303|rocket': { pos: 'n. / vi.', meaning: 'n. 火箭 vi. 迅速上升' },
  '303|orbit': { pos: 'n. / v.', meaning: 'n. 轨道 v. (绕…)做轨道运行' },
  /* 跨页：abstract vt.② 提取 在 P304 页首 */
  '303|abstract': { pos: 'a. / n. / vt.', meaning: 'a. 抽象的 n. 摘要 vt. ①做…的摘要 ②提取' },

  /* P304（书眉 299） */
  '304|paradox': { meaning: '①似乎矛盾而(可能)正确的说法 ②自相矛盾的人(或事物)' },
  '304|puzzle': { pos: 'v. / n.', meaning: 'v. ①(使)迷惑 ②(使)苦思 n. ①智力测验 ②难题' },
  '304|intent': { pos: 'n. / a.', meaning: 'n. 意图 a. ①专心的 ②急切的' },
  '304|concession': { meaning: '①妥协 ②特许 ③承认' },
  '304|loom': { pos: 'n. / vi.', meaning: 'n. 织布机 vi. ①隐现 ②即将来临' },
  '304|scenery': { meaning: '①景色 ②舞台布景' },
  /* 跨页：landscape 条头在 P304 页尾，vt.「美化…的景观」在 P305 页首 */
  '304|landscape': { pos: 'n. / vt.', meaning: 'n. 风景；风景画；全景 vt. 美化…的景观' },

  /* P305（书眉 300） */
  '305|fancy': { pos: 'vt. / n. / a.', meaning: 'vt. ①喜欢 ②想象 n. ①喜欢 ②想象力，幻想 a. ①昂贵的 ②别致的，花式的' },
  '305|charm': { pos: 'n. / vt.', meaning: 'n. ①魅力 ②符咒 vt. 吸引，迷住' },
  /* 跨页：invalid 的 n.「病弱者」在 P306 页首 */
  '305|invalid': { meaning: 'a. 无效的，站不住脚的 n. 病弱者' }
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
      id: 'pagebatch:30:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P296-P305 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch-auto-p296-${apply ? 'apply' : 'dry'}-2026-12-07.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, words: out.fixes.map(f => f.page + '|' + f.word + ' :: ' + Object.keys(f.after).join(',')), verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
