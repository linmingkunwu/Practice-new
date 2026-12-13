import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9669, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [36, 37, 38, 39, 40, 41, 42, 43, 44, 45];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  '36|accord': { pos: 'n. / vi. / vt.', meaning: 'n. ①一致，和谐 ②协议 vi. 一致(~with) vt. 给予' },
  '37|epidemic': { pos: 'n. / a.', meaning: 'n. ①流行病 ②流传 a. 流行极广的' },
  '38|approximate': { pos: 'a. / v.', meaning: 'a. 近似的 v. ①接近 ②计算…的近似值' },
  '38|incidently': { word: 'incidentally', phonetic: '/ˌɪnsɪˈdentəli/' },
  '38|pursue': { phonetic: '/pəˈsjuː/', meaning: '①追求，继续进行 ②追赶' },
  '39|pursuit': { meaning: '①追求 ②追赶 ③[常 pl.]嗜好' },
  '39|burglar': { phonetic: '/ˈbɜːɡlə/' },
  '39|engage': { pos: 'vt. / vi.', meaning: 'vt. ①吸引，占用 ②使从事，使参与 ③雇用 ④使订婚 vi. 从事于' },
  '39|indulge': { pos: 'vt. / vi.', meaning: 'vt. ①使沉溺于 ②纵容 vi. (~in)沉溺' },
  '40|concern': { pos: 'n. / vt.', meaning: 'n. ①关切的事 ②关心，担心 ③关系，关联 ④公司 vt. ①有关 ②使关心' },
  '40|dependent': { meaning: '①依靠的 ②取决于…的' },
  '41|independent': { pos: 'a.', phonetic: '/ˌɪndɪˈpendənt/' },
  '41|attendant': { pos: 'n. / a.', meaning: 'n. 服务人员，乘务员 a. 随之而产生的' },
  '41|assist': { pos: 'v. / n.', meaning: 'v. 帮助 n. 帮助' },
  '41|aid': { pos: 'n. / vt.', meaning: 'n. ①救助 ②辅助物 vt. 援助' },
  '41|secure': { pos: 'a. / vt.', meaning: 'a. ①安全的 ②牢固的 ③无忧虑的 vt. ①得到 ②使安全 ③使牢固' },
  '42|shelter': { pos: 'n. / vt.', meaning: 'n. ①遮蔽处 ②住所 ③掩蔽 vt. 庇护，掩蔽' },
  '42|resident': { pos: 'n. / a.', meaning: 'n. ①居民 ②住院医生 a. ①居住的 ②住校的，住院的' },
  '43|comb': { pos: 'n. / vt.', meaning: 'n. 梳子，细齿梳 vt. 彻底搜查' },
  '43|sum': { pos: 'n. / vi.', meaning: 'n. ①总数 ②金额 ③算术 vi. 共计' },
  '43|overtime': { pos: 'n. / ad.', meaning: 'n. ①超时工作 ②加班费 ad. 加班' },
  '43|disregard': { pos: 'vt. / n.', meaning: 'vt. 漠视 n. 漠视' },
  '44|physical': { pos: 'a. / n.', meaning: 'a. ①身体的 ②物理的 ③物质的 n. 体检' },
  '44|ecology': { meaning: '①生态 ②生态学' }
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
      id: 'pagebatch:4:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P36-P45 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch4-${apply ? 'apply' : 'dry'}-2026-12-06.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
