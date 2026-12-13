import { spawn } from 'child_process';
import fs from 'fs';

/* 导入人工撰写的 18 组近义辨析，例句取自教材词条，练习题由例句挖空生成。
 * 标 source='ai_supplement'（辨析文字为助手撰写），词与例句仍来自教材。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9572);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DATA = 'E:/Git/english-vocab-lab/p1/synonym-groups-authored.json';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-synonym-import-2026-12-05.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function IMPORT(groups) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const es = await TB.entries(B.id, true);
  const by = new Map();
  for (const e of es) { const k = String(e.word || '').toLowerCase(); if (!by.has(k)) by.set(k, e); }
  const before = STATE.groups.length;
  const added = [], skipped = [];
  for (const g of groups) {
    const words = g.members.map(m => m.word);
    const members = [];
    for (const m of g.members) {
      const e = by.get(m.word.toLowerCase());
      if (!e) { skipped.push({ group: g.title, word: m.word, why: '词条不存在' }); continue; }
      const raw = String(e.example || '');
      const cut = raw.search(/[\u4e00-\u9fa5]/);
      const en = (cut > 0 ? raw.slice(0, cut) : raw).trim();
      const zh = cut > 0 ? raw.slice(cut).trim() : '';
      members.push({
        word: m.word, core: m.core || '', focus: m.focus || '', degree: '', formality: '',
        context: m.context || '', emotion: '', collocations: '', example: en, exampleZh: zh, swap: ''
      });
    }
    if (members.length < 2) { skipped.push({ group: g.title, why: '成员不足' }); continue; }
    const exercises = [];
    for (const m of members) {
      if (exercises.length >= 2) break;
      const en = m.example;
      if (!en) continue;
      const re = new RegExp('\\b' + m.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
      if (!re.test(en)) continue;
      const sentence = en.replace(re, '_____');
      const options = members.map(x => x.word);
      exercises.push({
        type: 'choice', sentence, zh: m.exampleZh || '',
        options, answer: options.indexOf(m.word),
        explanation: `${m.word}：${m.core}。${m.focus}。`
      });
    }
    const id = 'g-ai-' + words[0].toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + words.length;
    if (STATE.groups.some(x => x.id === id)) { skipped.push({ group: g.title, why: '已存在' }); continue; }
    const obj = {
      id, title: g.title, core: g.core, note: g.note || '', members, exercises,
      source: 'ai_supplement', reviewed: 'assistant', bookId: B.id,
      pageNo: by.get(words[0].toLowerCase())?.pageNo || 0
    };
    await DB.put('groups', obj);
    STATE.groups.push(obj);
    added.push({ id, title: g.title, members: members.length, exercises: exercises.length });
  }
  return { before, after: STATE.groups.length, added: added.length, skipped, groups: added };
}

(async () => {
  const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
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
    const out = await ev(`(${IMPORT.toString()})(${JSON.stringify(data.groups)})`, 300000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
