import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9696, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [226, 227, 228, 229, 230, 231, 232, 233, 234, 235];

/* 第二十三批 P226-P235：逐页对照 2x 原图后确认的修正，只写有原页证据的字段 */
const FIX = {
  /* P229 — Lesson 16 起始；P226-P228 为练习/答案页，0 条 */
  '229|ally': { phonetic: '/ˈælaɪ/', pos: 'n. / v.', meaning: 'n. ①同盟者 ②支持者 v. (使)联合，结盟' },
  '229|alliance': { phonetic: '/əˈlaɪəns/' },
  '229|perceive': { pos: 'vt.', meaning: '①察觉，发觉 ②理解，领悟' },
  /* P230 */
  '230|gear': { pos: 'n. / vt.', meaning: 'n. ①齿轮，(排)挡 ②用具，设备，衣服 vt. 使适应，调整' },
  '230|bubble': { pos: 'n. / vi.', meaning: 'n. 泡 vi. 冒泡' },
  '230|plunge': { pos: 'vi. / vt.', meaning: 'vi. ①纵身投入 ②猛冲 ③猛跌，骤降 vt. ①把…投入 ②使突然陷入，遭受' },
  '230|slight': { pos: 'a. / vt. / n.', meaning: 'a. ①轻微的 ②纤细的 vt. 轻视 n. 轻视' },
  /* P231 */
  '231|implication': { meaning: '①含意，暗示 ②卷入，牵连' },
  '231|stereotype': { pos: 'n. / vt.', meaning: 'n. 陈规，老套 vt. 对…形成固定看法' },
  '231|envy': { pos: 'vt. / n.', meaning: 'vt. 妒忌 n. ①妒忌，羡慕 ②妒忌的对象，羡慕的目标' },
  '231|jealous': { meaning: '①妒忌的 ②精心守护的' },
  '231|emerge': { meaning: '①浮现，出现 ②(事实等)暴露' },
  '231|submerge': { pos: 'vi. / vt.', meaning: 'vi. 潜入水中 vt. 淹没' },
  /* P232 */
  '232|slot': { pos: 'n. / vt.', meaning: 'n. ①狭缝，狭槽 ②职位，空位 vt. 把…放入狭长开口中，把…纳入其中' },
  '232|bow': { meaning: 'n. ①弓 ②鞠躬，低头 vi. 鞠躬，低头 vt. ①低下(头) ②使俯下' },
  '232|stab': { pos: 'vt. / n.', meaning: 'vt. 刺，戳 n. 刺' },
  '232|counterbalance': { pos: 'vt. / n.', meaning: 'vt. ①使平衡 ②弥补，抵消 n. 平衡(力)，抗衡(力)' },
  /* P233 */
  '233|seal': { pos: 'n. / vt.', meaning: 'n. ①封条，图章 ②海豹 vt. 密封' },
  /* P234 */
  '234|sequence': { meaning: '①连续，一连串 ②次序' },
  '234|scent': { pos: 'n. / vt.', meaning: 'n. ①香味，气味 ②踪迹 ③香水 vt. ①嗅到 ②察觉' },
  '234|poison': { pos: 'n. / vt.', meaning: 'n. 毒药 vt. 使中毒' },
  '234|pollute': { meaning: '①污染 ②腐蚀' },
  '234|plastic': { pos: 'n. / a.', meaning: 'n. ①[常pl.]塑料 ②信用卡 a. 塑料(制)的，可塑的' },
  '234|dimension': { meaning: '①方面 ②尺寸，长度 ③[pl.]面积' }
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
      id: 'pagebatch:23:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P226-P235 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch23-${apply ? 'apply' : 'dry'}-2026-12-06.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
