import { spawn } from 'child_process';
import fs from 'fs';

/* 认知词表音标修正：只改已由原页确认的条目，走 tbReviewActionApply（保留原始值 + 可撤销）。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9541);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-cog-ipa-fix-2026-11-26.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const FIX = [
  { page: 401, word: 'gorilla', ipa: '/ɡəˈrɪlə/', old: "/'gɒrɪlə/" },
  { page: 401, word: 'zebra', ipa: '/ˈziːbrə/', old: "/'zɪbrə/" },
  { page: 401, word: 'alligator', ipa: '/ˈælɪɡeɪtə/', old: "/ə'lɪɡeɪtə/" },
  { page: 401, word: 'insecticide', ipa: '/ɪnˈsektɪsaɪd/', old: "/ɪn'sektaɪsaɪd/" },
  { page: 404, word: 'derelict', ipa: '/ˈderəlɪkt/', old: '/dɪˈrelɪkt/' },
  { page: 404, word: 'fairyland', ipa: '/ˈfeərɪlænd/', old: '/ˈfeərilaɪnd/' },
  { page: 407, word: 'halve', ipa: '/hɑːv/', old: '/hæv/' },
  { page: 407, word: 'hydroelectric', ipa: '/ˌhaɪdrəʊɪˈlektrɪk/', old: '/ˌhaɪdrəʊˈlektrɪk/' },
  { page: 407, word: 'fluorescent', ipa: '/ˌflʊəˈresənt/', old: '/fluːˈresənt/' }
];

async function APPLY(FIX) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const all = await TB.entries(B.id, true);
  const results = [];
  for (const f of FIX) {
    const targets = all.filter(e => e.pageNo === f.page && e.vocabularyLayer === 'cognitive' && e.word.toLowerCase() === f.word.toLowerCase());
    if (!targets.length) { results.push({ ...f, status: 'not-found' }); continue; }
    for (const t of targets) {
      if (t.phonetic === f.ipa) { results.push({ page: f.page, word: t.word, status: 'already', ipa: t.phonetic }); continue; }
      const log = await tbReviewActionApply(B, t, 'edit', {
        patch: { phonetic: f.ipa, phoneticOriginalBook: f.ipa },
        note: `音标专项校对：按原页 ${f.ipa} 修正（原 ${t.phonetic}）`
      });
      results.push({ page: f.page, word: t.word, status: 'fixed', from: t.phonetic, to: f.ipa, actionId: log.actionId });
    }
  }
  const after = await TB.entries(B.id, true);
  const still = FIX.map(f => {
    const l = after.filter(e => e.pageNo === f.page && e.word.toLowerCase() === f.word.toLowerCase());
    return { page: f.page, word: f.word, ipa: l.map(x => x.phonetic), ok: l.every(x => x.phonetic === f.ipa) };
  });
  return { results, still };
}

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg = l.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || l.find(x => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
    const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr, timeout = 300000) => {
      const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4000);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }
    const out = await ev(`(${APPLY.toString()})(${JSON.stringify(FIX)})`, 600000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
    const ok = out.still.every(x => x.ok);
    process.exit(ok ? 0 : 1);
  } finally { chrome.kill(); }
})();
