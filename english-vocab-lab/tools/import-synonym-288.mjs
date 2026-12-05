import { spawn } from 'child_process';
import fs from 'fs';

/* 导入 288 组人工辨析（366 条候选中逐条筛选后保留）。
 * - 辨析文字由助手逐组撰写，标 source='ai_supplement'、reviewed='assistant'
 * - 词、音标、释义、例句来自教材词条
 * - 练习题优先用教材例句挖空；没有例句的组用辨析要点生成词义选择题
 * - 导入前按“成员重合≥2”与现有组去重，写批次日志便于整批回滚 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9580);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DATA = 'E:/Git/english-vocab-lab/p1/synonym-authored-288.json';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-synonym-288-2026-12-05.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function IMPORT(payload) {
  const groups = payload.groups, tag = payload.tag;
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const es = await TB.entries(B.id, true);
  /* 词头常带变体写法：hono(u)rable、emphasize/-ise、cosy/cozy、wag(g)on。
     为每个词条生成全部等价写法，按字母归一化建索引，避免整组因一个词失配而丢失。 */
  const nk = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
  const variants = w => {
    const out = new Set(), add = x => { const k = nk(x); if (k) out.add(k); };
    const base = String(w || '').trim();
    const parts = base.split('/').map(x => x.trim()).filter(Boolean);
    const first = parts[0] || '';
    add(first);
    for (const p of parts.slice(1)) {
      if (p.startsWith('-')) { const tail = p.slice(1); add(first.slice(0, Math.max(0, first.length - tail.length)) + tail); }
      else add(p);
    }
    for (const p of [base, ...parts]) {
      add(p.replace(/[()]/g, ''));
      add(p.replace(/\([^)]*\)/g, ''));
    }
    return out;
  };
  const by = new Map();
  for (const e of es) for (const k of variants(e.word)) if (!by.has(k)) by.set(k, e);

  const setOf = g => new Set((g.members || []).map(m => String(m.word || '').toLowerCase()));
  const before = STATE.groups.length;
  const added = [], skipped = [], noEx = [];
  let totalEx = 0;

  for (const g of groups) {
    const words = g.m.map(x => x.w);
    const keys = words.map(w => w.toLowerCase());
    const dup = STATE.groups.find(x => keys.filter(k => setOf(x).has(k)).length >= 2);
    if (dup) { skipped.push({ title: g.t, why: '与现有组重合', with: dup.title }); continue; }

    const members = [];
    for (const m of g.m) {
      const e = by.get(nk(m.w));
      if (!e) { skipped.push({ title: g.t, word: m.w, why: '词条不存在' }); continue; }
      const raw = String(e.example || '');
      const cut = raw.search(/[\u4e00-\u9fa5]/);
      const en = (cut > 0 ? raw.slice(0, cut) : raw).trim();
      /* 译文尾巴常跟着原书的英文注释（a flight chart 航空地图），去掉以免干扰题干 */
      const zhRaw = cut > 0 ? raw.slice(cut).trim() : '';
      const zh = zhRaw.replace(/\s+[A-Za-z][A-Za-z'’\-]*(?:[\s,;:].*)?$/, '').trim();
      members.push({
        word: m.w, core: m.c, focus: m.f, degree: '', formality: '', context: '', emotion: '',
        collocations: '', example: en, exampleZh: zh, swap: '',
        meaning: String(e.meaning || ''), pos: String(e.pos || ''), pageNo: e.pageNo || 0
      });
    }
    if (members.length < 2) { skipped.push({ title: g.t, why: '成员不足' }); continue; }

    const exercises = [];
    /* 1) 教材例句挖空 */
    for (const m of members) {
      if (exercises.length >= 2) break;
      if (!m.example) continue;
      const re = new RegExp('\\b' + m.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
      if (!re.test(m.example)) continue;
      const options = members.map(x => x.word);
      exercises.push({
        type: 'choice', sentence: m.example.replace(re, '_____'), zh: m.exampleZh || '',
        options, answer: options.indexOf(m.word),
        explanation: `${m.word}：${m.core}。${m.focus}。`
      });
    }
    /* 2) 没有例句时，用辨析要点生成词义题 */
    if (exercises.length < 2) {
      for (const m of members) {
        if (exercises.length >= 2) break;
        if (!m.core) continue;
        const options = members.map(x => x.word);
        if (options.length < 2) continue;
        const prompt = m.core.replace(/[。；]$/, '');
        const hint = String(m.focus || '').replace(/[。；]$/, '');
        exercises.push({
          type: 'zhchoice', sentence: `“${prompt}${hint ? '，' + hint : ''}”对应哪个词？`,
          zh: m.meaning ? `${m.word}：${m.meaning}` : '',
          options, answer: options.indexOf(m.word),
          explanation: `${m.word}：${m.core}。${m.focus}。`
        });
      }
    }
    if (!exercises.length) { noEx.push(g.t); continue; }

    let id = 'g-ai-' + keys[0].replace(/[^a-z0-9]+/g, '-') + '-' + members.length;
    let n = 2;
    while (STATE.groups.some(x => x.id === id)) { id = 'g-ai-' + keys[0].replace(/[^a-z0-9]+/g, '-') + '-' + members.length + '-' + n; n++; }

    const obj = {
      id, title: g.t, core: g.c, note: g.n || '', gloss: g.gloss || '',
      members, exercises, source: 'ai_supplement', reviewed: 'assistant',
      bookId: B.id, pageNo: members[0].pageNo || 0, batchId: tag, createdAt: Date.now()
    };
    await DB.put('groups', obj);
    STATE.groups.push(obj);
    added.push({ id, title: g.t, members: members.length, exercises: exercises.length, fromExample: exercises.filter(x => x.type === 'choice').length });
    totalEx += exercises.length;
  }

  await DB.put('meta', {
    id: 'synbatch:' + tag, tag, at: Date.now(), by: 'assistant',
    note: 'P1 近义辨析扩充（366 条候选逐条筛选，288 组入库）',
    ids: added.map(x => x.id), total: added.length, exercises: totalEx,
    skipped, undone: false
  });

  return {
    before, after: STATE.groups.length, added: added.length, totalEx,
    withExampleExercises: added.filter(x => x.fromExample > 0).length,
    zeroExercise: noEx.length, skipped: skipped.length, skippedDetail: skipped.slice(0, 40),
    addedDetail: added, tag
  };
}

(async () => {
  const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  const tag = 'syn288-' + Date.now().toString(36);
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
    const ev = async (expr, timeout = 600000) => {
      const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4000);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }
    const out = await ev(`(${IMPORT.toString()})(${JSON.stringify({ groups: data.groups, tag })})`, 600000);
    console.log(JSON.stringify({ before: out.before, after: out.after, added: out.added, totalEx: out.totalEx, withExampleExercises: out.withExampleExercises, zeroExercise: out.zeroExercise, skipped: out.skipped }, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
