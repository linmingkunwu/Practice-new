import { spawn } from 'child_process';
import fs from 'fs';

/* 把教材例句里确认为被动用法的搭配改成 "be + 过去分词 + 介词"。
 * 只处理 source='ai_supplement' 的词组；主动句、形容词不动。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9564);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-passive-collocations-2026-12-05.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const IRREG = {
  bear: 'borne', begin: 'begun', bind: 'bound', break: 'broken', build: 'built', catch: 'caught',
  choose: 'chosen', deal: 'dealt', do: 'done', draw: 'drawn', drive: 'driven', eat: 'eaten',
  feed: 'fed', find: 'found', forbid: 'forbidden', forget: 'forgotten', forgive: 'forgiven',
  freeze: 'frozen', give: 'given', hide: 'hidden', hold: 'held', keep: 'kept', know: 'known',
  lead: 'led', leave: 'left', lose: 'lost', make: 'made', mean: 'meant', meet: 'met', pay: 'paid',
  put: 'put', read: 'read', ride: 'ridden', say: 'said', see: 'seen', sell: 'sold', send: 'sent',
  set: 'set', show: 'shown', speak: 'spoken', spend: 'spent', steal: 'stolen', stick: 'stuck',
  strike: 'struck', take: 'taken', teach: 'taught', tell: 'told', think: 'thought', throw: 'thrown',
  understand: 'understood', win: 'won', write: 'written', mistreat: 'mistreated'
};

function participle(w) {
  const x = String(w || '').toLowerCase();
  if (IRREG[x]) return IRREG[x];
  if (/e$/.test(x)) return x + 'd';
  if (/[^aeiou]y$/.test(x)) return x.slice(0, -1) + 'ied';
  if (/^(stop|plan|drop|refer|prefer|occur|commit|control|admit|permit|equip|tag|rob|compel|propel|patrol|regret|spot|step|ship|shop|skip|slip|snap|stab|stem|stir|strap|strip|swap|trap|trim|trip|wrap|beg|chat|chop|drag|fit|grip|jam|map|pin|plug|pop|scan|sip|top)$/.test(x)) return x + x.slice(-1) + 'ed';
  return x + 'ed';
}

async function FIX(IRREG) {
  const participle = w => {
    const x = String(w || '').toLowerCase();
    if (IRREG[x]) return IRREG[x];
    if (/e$/.test(x)) return x + 'd';
    if (/[^aeiou]y$/.test(x)) return x.slice(0, -1) + 'ied';
    if (/^(stop|plan|drop|refer|prefer|occur|commit|control|admit|permit|equip|tag|rob|compel|propel|patrol|regret|spot|step|ship|shop|skip|slip|snap|stab|stem|stir|strap|strip|swap|trap|trim|trip|wrap|beg|chat|chop|drag|fit|grip|jam|map|pin|plug|pop|scan|sip|top)$/.test(x)) return x + x.slice(-1) + 'ed';
    return x + 'ed';
  };
  const rows = (STATE.phrases || []).filter(p => p.source === 'ai_supplement');
  const changes = [];
  for (const p of rows) {
    if (/^be\s+/i.test(p.phrase)) continue;
    const w = String(p.word || '').toLowerCase();
    const part = participle(w);
    const forms = new Set([part, w + 'ed', w + 'd']);
    const re = /\b(?:is|are|was|were|be|been|being|get|got|gets|getting)\s+([a-z]+)\b/gi;
    let passive = false;
    for (const m of String(p.example || '').matchAll(re)) {
      if (forms.has(m[1].toLowerCase())) { passive = true; break; }
    }
    if (!passive) continue;
    const old = p.phrase;
    p.phrase = 'be ' + part + ' ' + p.prep;
    p.structure = '被动搭配：be + ' + part + ' + ' + p.prep;
    p.updatedAt = Date.now();
    await DB.put('phrases', p);
    changes.push({ word: p.word, prep: p.prep, from: old, to: p.phrase, example: (p.example || '').slice(0, 80) });
  }
  return { checked: rows.length, changed: changes.length, changes };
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
    const out = await ev(`(${FIX.toString()})(${JSON.stringify(IRREG)})`, 300000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
