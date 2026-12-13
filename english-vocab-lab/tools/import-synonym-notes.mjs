import { spawn } from 'child_process';
import fs from 'fs';

/* 导入用户笔记整理的 15 组近义辨析；与已有组按成员重叠合并。
 * 词/例句来自教材；辨析文字来自用户笔记。source='user_notes'。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9575);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DATA = 'E:/Git/english-vocab-lab/p1/synonym-groups-user-notes.json';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-synonym-notes-import-2026-12-05.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function IMPORT(groups) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const es = await TB.entries(B.id, true);
  const by = new Map();
  for (const e of es) { const k = String(e.word || '').toLowerCase(); if (!by.has(k)) by.set(k, e); }
  const before = STATE.groups.length;
  const added = [], updated = [], skipped = [];

  for (const g of groups) {
    const words = g.members.map(m => m.word.toLowerCase());
    let existing = null, best = 1;
    for (const x of STATE.groups) {
      if (x.source === 'user_notes') continue;
      const xs = (x.members || []).map(m => String(m.word || '').toLowerCase());
      const inter = xs.filter(w => words.includes(w)).length;
      if (inter > best) { best = inter; existing = x; }
    }
    const members = g.members.map(m => {
      const e = by.get(m.word.toLowerCase());
      const raw = e ? String(e.example || '') : '';
      const cut = raw.search(/[\u4e00-\u9fa5]/);
      return {
        word: m.word, core: m.core || '', focus: m.focus || '', degree: '', formality: '',
        context: m.context || '', emotion: '', collocations: '',
        example: cut > 0 ? raw.slice(0, cut).trim() : raw.trim(),
        exampleZh: cut > 0 ? raw.slice(cut).trim() : '', swap: ''
      };
    });
    const exercises = [];
    for (const m of members) {
      if (exercises.length >= 2) break;
      const re = new RegExp('\\b' + m.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
      if (!m.example || !re.test(m.example)) continue;
      const options = members.map(x => x.word);
      exercises.push({ type: 'choice', sentence: m.example.replace(re, '_____'), zh: m.exampleZh, options, answer: options.indexOf(m.word), explanation: `${m.word}：${m.core}。${m.focus}。` });
    }
    let k = 0;
    while (exercises.length < 2 && k < members.length) {
      const m = members[k++];
      if (!m.core) continue;
      const options = members.map(x => x.word);
      exercises.push({ type: 'zhchoice', sentence: `表示“${m.core}”，应选：`, options, answer: options.indexOf(m.word), explanation: `${m.word}：${m.core}。${m.focus}。` });
    }
    if (existing) {
      existing.title = g.title; existing.core = g.core; existing.note = g.note || '';
      existing.members = members; existing.exercises = exercises;
      existing.source = 'user_notes'; existing.reviewed = 'user'; existing.bookId = B.id;
      await DB.put('groups', existing);
      updated.push({ id: existing.id, title: g.title, members: members.length, exercises: exercises.length, mergedFrom: best });
    } else {
      const id = 'g-note-' + words[0].replace(/[^a-z0-9]+/g, '-') + '-' + words.length;
      if (STATE.groups.some(x => x.id === id)) { skipped.push({ title: g.title, why: '已存在' }); continue; }
      const obj = { id, title: g.title, core: g.core, note: g.note || '', members, exercises, source: 'user_notes', reviewed: 'user', bookId: B.id, pageNo: by.get(words[0])?.pageNo || 0 };
      await DB.put('groups', obj); STATE.groups.push(obj);
      added.push({ id, title: g.title, members: members.length, exercises: exercises.length });
    }
  }
  return { before, after: STATE.groups.length, added: added.length, updated: updated.length, addedList: added, updatedList: updated, skipped };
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
