import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9677, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [56, 57, 58, 59, 60, 61, 62, 63, 64, 65];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  '56|inclusiv': { word: 'inclusive', phonetic: "/ɪn'klu:sɪv/" },
  '56|eradicate': { meaning: '根除，消灭，杜绝' },
  '56|intense': { meaning: '①强烈的，紧张的 ②专注的 ③热情的' },
  '56|intensive': { meaning: '①加强的 ②精工细作的' },
  '56|concentrate': { pos: 'vi. / vt. / n.', meaning: 'vi. ①全神贯注 ②集中 vt. ①集中 ②浓缩 n. 浓缩物' },
  '56|grave': { pos: 'n. / a.', meaning: 'n. 坟墓 a. ①严重的 ②严肃的' },
  '56|gravity': { meaning: '①重力 ②严重 ③严肃' },
  '56|amount': { pos: 'n. / vi.', meaning: 'n. ①数量 ②总数 vi. ①合计 ②等同' },
  '57|mount': { pos: 'vt. / vi. / n.', meaning: 'vt. ①骑上，登上 ②准备，发动 ③安放 vi. 增加 n. [M-]山' },
  '57|excess': { pos: 'n. / a.', meaning: 'n. ①过度 ②超过 a. 额外的' },
  '57|underline': { meaning: '①在…下面划线 ②强调' },
  '57|utility': { meaning: '①功用，效用 ②[常 pl.]公用事业' },
  '57|premise': { meaning: '①[pl.]经营场址 ②前提' },
  '58|hypothesis': { meaning: '假说，前提' },
  '58|phenomenon': { meaning: '①现象 ②非凡的人' },
  '58|dedicate': { meaning: '①题献词于…上 ②(to)把…献给' },
  '58|toast': { pos: 'n. / vt.', meaning: 'n. ①烤面包 ②祝酒 vt. ①烘，烤 ②为…干杯' },
  '58|memorial': { pos: 'a. / n.', meaning: 'a. 纪念的，悼念的 n. 纪念碑' },
  '58|wisdom': { meaning: '①明智 ②智慧' },
  '58|wit': { meaning: '①风趣 ②[常 pl.]智力，才智' },
  '58|organ': { meaning: '①器官 ②机构 ③新闻媒介，机关报 ④风琴' },
  '58|organize/-ise': { meaning: '①组织 ②使有条理' },
  '62|exhaust': { pos: 'vt. / n.', meaning: 'vt. ①使筋疲力尽 ②用完 ③详尽论述 n. ①排气装置 ②废气' },
  '62|exploit': { pos: 'vt. / n.', meaning: 'vt. ①剥削 ②利用 n. [常 pl.]业绩' },
  '62|debate': { pos: 'n. / v.', meaning: 'n. 辩论 v. 辩论' },
  '63|scrap': { pos: 'n. / vt.', meaning: 'n. ①碎片；少量 ②废金属 ③[pl.]残羹剩饭 vt. 废弃' },
  '63|slice': { pos: 'n. / vt.', meaning: 'n. ①薄片 ②一份，部分 vt. 切(片)' },
  '64|tame': { pos: 'a. / vt.', meaning: 'a. ①驯服的，温顺的 ②沉闷的 vt. 驯化' },
  '64|civilian': { pos: 'n. / a.', meaning: 'n. 平民，百姓 a. 平民的，百姓的' },
  '64|sacrifice': { pos: 'n. / vt.', meaning: 'n. ①牺牲 ②献祭，祭品 vt. ①牺牲 ②献祭' },
  '65|adjust': { pos: 'vt. / vi.', meaning: 'vt. 调整 vi. (~to)适应' },
  '65|conform': { meaning: '①遵守，适应 ②一致' },
  '65|pose': { pos: 'vt. / vi. / n.', meaning: 'vt. ①造成 ②提出 vi. ①摆姿势 ②假装 n. 样子' }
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
      id: 'pagebatch:6:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P56-P65 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch6-${apply ? 'apply' : 'dry'}-2026-12-06.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
