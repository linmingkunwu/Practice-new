import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9660, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  '7|refrain': { pos: 'vi. / n.', meaning: 'vi. 抑制，戒除 n. (诗歌的)叠句' },
  '8|bonus': { meaning: '①奖金 ②额外给予的东西' },
  '9|enlarge': { meaning: '①扩大，扩充 ②放大' },
  '9|expose': { meaning: '①暴露 ②使处于…作用之下 ③揭露' },
  '9|resign': { meaning: '①辞职，放弃 ②使顺从' },
  '12|regain': { meaning: '①取回，恢复 ②重回，重返' },
  '13|approach': { meaning: 'v. 靠近 n. ①靠近，临近 ②途径，方法' },
  '13|acquisition': { meaning: '①取得，获得，习得 ②获得物' },
  '13|respectable': { meaning: '①可敬的，高尚的，体面的 ②相当不错的' },
  '13|essential': { pos: 'a. / n.', meaning: 'a. ①必不可少的 ②本质的 n. ①[常 pl.]要素，要点 ②必需品' },
  '14|suspense': { meaning: '悬念，焦虑，挂念' },
  '15|feast': { pos: 'n. / vi.', meaning: 'n. ①盛宴 ②节日 vi. ①(~on)尽情地吃 ②参加宴会' }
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
    for (const pn of pages) verify.push(await p1PageVerify(B, pn, { by }));
    await DB.put('meta', {
      id: 'pagebatch:1:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P6-P15 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch1-${apply ? 'apply' : 'dry'}-2026-12-06.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
