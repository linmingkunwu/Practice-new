import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9671, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [46, 47, 48, 49, 50, 51, 52, 53, 54, 55];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  '47|fundamental': { pos: 'a. / n.', meaning: 'a. 基本的 n. [pl.]基本原则' },
  '48|principal': { pos: 'a. / n.', meaning: 'a. 主要的，最重要的 n. ①校长 ②资本，本金 ③主角' },
  '48|principle': { meaning: '①基本原则 ②基本信念，信条' },
  '48|cardinal': { pos: 'a. / n.', meaning: 'a. ①基本的，主要的 ②深红的 n. 深红色；基数；红衣主教' },
  '48|primary': { meaning: '①首要的 ②初级的，最初的' },
  '48|prime': { pos: 'a. / n. / vt.', meaning: 'a. ①首要的 ②最好的 n. 青春；全盛时期 vt. 使准备好' },
  '48|initial': { pos: 'a. / n.', meaning: 'a. 开始的 n. [pl.]首字母' },
  '49|initiate': { pos: 'vt. / n.', phonetic: '/ɪˈnɪʃieɪt/', meaning: 'vt. ①开始 ②使初步了解 ③接纳 n. 新加入组织的人' },
  '49|reform': { pos: 'v. / n.', meaning: 'v. ①改革，改良 ②改正，改过自新 n. ①改革 ②改正' },
  '49|counter': { pos: 'n. / vt.', meaning: 'n. ①柜台 ②计数器 ③筹码 vt. 反驳' },
  '50|competitive': { meaning: '①竞争的 ②好竞争的 ③有竞争力的' },
  '51|view': { pos: 'n. / vt.', meaning: 'n. ①看法 ②观察，视域 ③景色 vt. 看待，估量' },
  '51|observe': { meaning: '①注意到 ②观察 ③评说 ④遵守' },
  '51|skim': { pos: 'vt. / vi.', meaning: 'vt. ①撇 ②掠过 ③浏览 vi. 浏览，略读' },
  '51|scan': { pos: 'vt. / n.', meaning: 'vt. ①细看 ②扫描 ③浏览 n. 扫描' },
  '51|overlook': { meaning: '①忽视 ②宽恕 ③俯瞰' },
  '52|glimpse': { pos: 'n. / vt.', meaning: 'n. 一瞥 vt. 瞥见' },
  '52|glare': { pos: 'vi. / n.', meaning: 'vi. ①怒视 ②发出刺眼的光 n. ①强光 ②怒视 ③炫耀' },
  '52|gleam': { pos: 'vi. / n.', meaning: 'vi. ①闪烁 ②(~with)闪现，流露 n. ①微光 ②闪光，流露' },
  '52|glitter': { pos: 'vi. / n.', meaning: 'vi. 闪耀 n. 闪光；耀眼' },
  '52|glow': { pos: 'n. / vi.', meaning: 'n. ①光亮 ②脸红 ③激情 vi. ①发热 ②(脸)红 ③洋溢' },
  '52|glimmer': { pos: 'vi. / n.', meaning: 'vi. 发出闪烁的微光 n. 微光，微弱的光' },
  '53|excel': { pos: 'vi. / vt.', meaning: 'vi. (~at, in)突出 vt. 胜过' },
  '53|conspicuous': { meaning: '显眼的，引人注目的' },
  '53|remark': { pos: 'vt. / vi. / n.', meaning: 'vt. 评论说 vi. (~on)谈论，评论 n. 评论，话语' },
  '53|detail': { pos: 'n. / vt.', meaning: 'n. ①细节 ②枝节 vt. 详述' },
  '54|comment': { pos: 'n. / vt.', meaning: 'n. ①评论 ②闲话 vt. 评论' },
  '54|react': { meaning: '①反应 ②反对 ③起化学反应 ④影响' },
  '54|reaction': { meaning: '①反应，反作用 ②反动' },
  '54|impress': { meaning: '①使铭记 ②印，压印' },
  '54|grace': { pos: 'n. / vt.', meaning: 'n. ①优美 ②[常 pl.]风度 ③宽限 vt. 使优美' },
  '54|gracious': { pos: 'a. / int.', meaning: 'a. ①和蔼的 ②优美的，雍容华贵的 int. 天哪' },
  '54|disgrace': { pos: 'n. / vt.', meaning: 'n. 耻辱 vt. ①使丢脸 ②使蒙羞' },
  '55|comprehensive': { meaning: '①综合的 ②广泛的' },
  '55|extend': { pos: 'vt. / vi.', meaning: 'vt. ①延长 ②扩展 ③提供 vi. 延伸' },
  '55|exclusive': { pos: 'a. / n.', meaning: 'a. ①奢华的 ②独有的 ③排斥的 ④(-of)不包括…的 n. 独家新闻' },
  '55|extent': { meaning: '①程度，范围 ②广度' }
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
      id: 'pagebatch:5:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P46-P55 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch5-${apply ? 'apply' : 'dry'}-2026-12-06.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
