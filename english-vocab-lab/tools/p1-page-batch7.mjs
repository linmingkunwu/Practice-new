import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9679, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [66, 67, 68, 69, 70, 71, 72, 73, 74, 75];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  '66|signal': { pos: 'n. / v. / a.', meaning: 'n. ①信号 ②标志 v. ①发信号 ②表示 a. 显著的' },
  '66|gesture': { pos: 'n. / v.', meaning: 'n. ①姿势 ②表示 v. 做手势' },
  '66|label': { pos: 'n. / vt.', meaning: 'n. ①标签 ②称号 vt. ①贴标签于 ②把…称为' },
  '66|tag': { pos: 'n. / vt.', meaning: 'n. 标签 vt. 给…加上标签' },
  '66|readily': { meaning: '①乐意地 ②容易地' },
  '66|prompt': { pos: 'vt. / a. / n.', meaning: 'vt. ①促使 ②提示 a. 敏捷的，及时的 n. 提词，提示' },
  '66|instant': { pos: 'a. / n.', meaning: 'a. ①即刻的 ②紧急的 ③速溶的 n. 瞬间' },
  '67|advanced': { meaning: '①先进的 ②高级的 ③年迈的' },
  '67|urge': { pos: 'vt. / n.', meaning: 'vt. ①鼓励 ②竭力主张 ③催促 n. 强烈的欲望' },
  '67|prior': { meaning: '优先的，在前的' },
  '67|leak': { pos: 'v. / n.', meaning: 'v. ①漏 ②泄露 n. ①漏洞，泄漏 ②(消息等)走漏' },
  '68|drip': { pos: 'v. / n.', meaning: 'v. 滴 n. ①滴水声 ②滴下的液体' },
  '68|drain': { pos: 'v. / n.', meaning: 'v. ①排走 ②耗竭 n. ①耗竭 ②排水管' },
  '68|spill': { pos: 'v. / n.', meaning: 'v. 溢出，洒落 n. 溢出' },
  '68|overflow': { pos: 'v. / n.', meaning: 'v. ①溢出 ②充满 n. ①容纳不下的物(或人) ②溢流口' },
  '68|overthrow': { pos: 'vt. / n.', meaning: 'vt. 推翻，终止 n. 推翻，终止' },
  '69|overturn': { pos: 'vt. / vi.', meaning: 'vt. ①使翻转 ②颠覆 vi. 翻转' },
  '69|component': { pos: 'n. / a.', meaning: 'n. ①成分 ②部件 a. 组成的' },
  '70|mock': { pos: 'vt. / vi. / a.', meaning: 'vt. ①嘲笑 ②(为了取笑)模仿 vi. 嘲笑 a. ①模拟的 ②假的' },
  '70|minor': { pos: 'a. / n. / vi.', meaning: 'a. 较小的，次要的 n. 未成年人 vi. (~in)副修' },
  '70|minimum': { pos: 'n. / a.', meaning: 'n. 最低限度，最少 a. 最小的' },
  '71|maximum': { pos: 'a. / n.', meaning: 'a. 最高的，最大的 n. 最大限度' },
  '71|sensation': { meaning: '①感觉能力 ②轰动' },
  '71|unique': { meaning: '①唯一的，独特的 ②极不寻常的' },
  '71|incident': { meaning: '①发生的事 ②(常指)暴力事件，敌对冲突' },
  '71|hence': { meaning: '①因此 ②今后' },
  '71|circular': { pos: 'a. / n.', meaning: 'a. ①圆形的 ②循环的 n. 通知' },
  '71|circuit': { meaning: '①电路 ②环行' },
  '72|define': { meaning: '①下定义 ②限定' },
  '72|entry': { meaning: '①参赛的人(或物) ②进入 ③入口处 ④登记' },
  '72|sack': { pos: 'n. / vt.', meaning: 'n. ①麻袋 ②[the~]解雇 ③[the~]洗劫 vt. ①解雇 ②洗劫' },
  '72|portion': { pos: 'n. / vt.', meaning: 'n. 一部分，一份 vt. (~out)分配' },
  '72|ancient': { meaning: '①古代的 ②年老的' },
  '72|ancestor': { meaning: '①祖先 ②先驱' },
  '73|marital': { phonetic: '/ˈmærɪtl/' },
  '73|divorce': { pos: 'n. / v.', meaning: 'n. ①离婚 ②分离 v. ①离婚 ②分离' }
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
      id: 'pagebatch:7:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P66-P75 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch7-${apply ? 'apply' : 'dry'}-2026-12-06.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
