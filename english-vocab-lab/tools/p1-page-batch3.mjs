import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9666, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [26, 27, 28, 29, 30, 31, 32, 33, 34, 35];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  '26|appreciate': { pos: 'vt. / vi.', meaning: 'vt. ①重视，欣赏 ②感激 ③领会 vi. 增值' },
  '26|benefit': { pos: 'n. / v.', meaning: 'n. ①好处，益处 ②救济金 v. 有益于，得益' },
  '28|strain': { pos: 'n. / v.', meaning: 'n. ①拉紧；张力 ②极度紧张 ③扭伤 ④[常 pl.]旋律；品种；气质 v. ①扭伤 ②拉紧 ③尽力，用尽全力' },
  '28|bruise': { pos: 'n. / v.', meaning: 'n. ①青肿 ②(水果等的)伤痕 v. 使受淤伤' },
  '29|scratch': { pos: 'v. / n.', meaning: 'v. ①抓，搔 ②刮擦，刻画 n. 抓；抓痕' },
  '29|pace': { pos: 'n. / vi.', meaning: 'n. ①(一)步 ②速度 vi. 踱步' },
  '30|holy': { meaning: '①神圣的 ②虔诚的' },
  '30|sacred': { meaning: '①神圣的 ②宗教(性)的' },
  '30|bless': { meaning: '①使有幸得到 ②为…祈神赐福(或保佑)' },
  '30|institution': { meaning: '①社会公共机构 ②制度，习俗 ③设立，创立' },
  '33|consistent': { meaning: '①坚持的，一贯的 ②一致的' },
  '33|vary': { pos: 'vi. / vt.', meaning: 'vi. 变化 vt. 使多样化' },
  '33|variable': { pos: 'a. / n.', meaning: 'a. ①易变的 ②可变的 n. 可变因素' },
  '33|misfortune': { meaning: '不幸，逆境；不幸事故' },
  '34|spontaneous': { meaning: '①自发的，无意识的 ②天真率直的' },
  '34|substance': { meaning: '①物质 ②实质，重要性 ③主旨，要旨 ④根据' },
  '34|substantial': { meaning: '①大量的 ②坚固的 ③实质的' },
  '34|synthetic': { meaning: '①合成的，人造的 ②虚假的' },
  '34|crude': { meaning: '①粗鲁的 ②天然的，未加工的' },
  '35|raw': { phonetic: '/rɔː/' },
  '35|defect': { pos: 'n. / vi.', meaning: 'n. 缺点，缺陷 vi. 叛变' },
  '35|condemn': { meaning: '①谴责，指责 ②判…刑' },
  '35|reproach': { pos: 'vt. / n.', meaning: 'vt. 责备 n. 责备' },
  '35|rebuke': { pos: 'n. / vt.', meaning: 'n. 谴责，指责，斥责 vt. 指责，谴责' }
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
    if (apply) { Object.assign(e, after); e.updatedAt = Date.now(); await DB.put('bookentries', e); }
  }
  let verify = [];
  if (apply) {
    for (const pn of pages) {
      const n = es.filter(e => e.pageNo === pn).length;
      if (!n) { verify.push({ pageNo: pn, verified: 0, skipped: 0, empty: true }); continue; }
      verify.push(await p1PageVerify(B, pn, { by }));
    }
    await DB.put('meta', {
      id: 'pagebatch:3:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P26-P35 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch3-${apply ? 'apply' : 'dry'}-2026-12-06.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
