import { spawn } from 'child_process';
import fs from 'fs';

/* P3 认知词表补录：8 页 cognitive_wordlist，独立分类 cognitive，入库但不进默认学习范围。
 * 逐页调用硅基流动，解析后写入条目，再批量导入主档并打标。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9534);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-cognitive-import-2026-11-26.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function COGNITIVE(PAGES, SIDE, SPLIT) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const PROMPT = `这是《HY新版专四词汇8000》书后的认知词表页（双栏排版）。请按阅读顺序提取本页所有词条，只输出 JSON：
{"pageType":"cognitive_wordlist","entries":[{"word":"","phonetic":"","pos":"","meaning":""}]}
规则：
1. word 只保留词头原文；连字符或斜杠形式（如 dependant/-ent）照原样保留。
2. phonetic 保留原书斜杠与重音符号。
3. pos 用原书缩写（n. / v. / a. / ad. / vt. 等）。
4. meaning 只保留中文释义，去掉英文与例句。
5. 释义跨行时并入同一条。
6. 不要输出例句、派生词、助记；不要编造。
7. 只输出 JSON，不要代码块。`;

  const before = {
    words: (STATE.words || []).length,
    studyDefault: (await TB.studyEntries(B.id)).length,
    studyWithCognitive: (await TB.studyEntries(B.id, { includeCognitive: true })).length
  };

  const pages = await TB.pages(B.id, true);
  const perPage = [];
  const failures = [];

  const parseJson = raw => {
    let t = String(raw || '').trim();
    t = t.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) t = t.slice(a, b + 1);
    return JSON.parse(t);
  };

  for (const n of PAGES) {
    const p = pages.find(x => x.pageNo === n);
    if (!p) { failures.push({ n, error: 'page not found' }); continue; }
    try {
      const img = await TB.pageImage(p.id);
      const base = await IMG.downscale(img, SIDE || 1800);
      /* 密集页按左右半页切（53% + 6% 重叠），每半单独识别再合并 */
      const halves = [];
      if (SPLIT) {
        const cut = async (sx, sw) => {
          const im = new Image(); im.src = base; await im.decode();
          const cv = document.createElement('canvas');
          cv.width = Math.round(im.width * sw); cv.height = im.height;
          cv.getContext('2d').drawImage(im, Math.round(im.width * sx), 0, Math.round(im.width * sw), im.height, 0, 0, cv.width, cv.height);
          const url = await IMG.downscale(cv.toDataURL('image/jpeg', 0.9), SIDE || 1800);
          cv.width = 0; cv.height = 0;
          return url;
        };
        halves.push(await cut(0, 0.53), await cut(0.47, 0.53));
      } else {
        halves.push(base);
      }
      const parts = [];
      for (const scaled of halves) {
      /* 单次最多 3 次尝试：DNS/连接重置是外部抖动，不重试就会整页丢 */
      let resp = null, lastErr = null;
      for (let attempt = 1; attempt <= 3 && !resp; attempt++) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 600000);
          const r = await fetch('http://127.0.0.1:8790/v1/chat/completions', {
            method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: 'Qwen/Qwen3-VL-30B-A3B-Instruct', temperature: 0, max_tokens: 16384,
              messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: scaled } }] }]
            })
          });
          clearTimeout(timer);
          if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + (await r.text()).slice(0, 120));
          resp = r;
        } catch (e) { lastErr = e; if (attempt < 3) await new Promise(res => setTimeout(res, 20000)); }
      }
      if (!resp) throw lastErr || new Error('请求失败');
      const json = await resp.json();
      const raw = String((json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '');
      if (!raw.trim()) throw new Error('空文本');
      const parsed = parseJson(raw);
      const got = (parsed.entries || []).map(e => ({
        word: String(e.word || '').trim(),
        phonetic: String(e.phonetic || '').trim(),
        pos: String(e.pos || '').trim().replace(/\s+/g, ' '),
        meaning: String(e.meaning || '').trim()
      })).filter(e => e.word && /[A-Za-z]/.test(e.word));
      parts.push({ entries: got, raw, usage: json.usage || null });
      }
      /* 合并两半并按词头去重（保留释义更长的一条） */
      const map = new Map();
      for (const part of parts) for (const e of part.entries) {
        const k = e.word.toLowerCase();
        const prev = map.get(k);
        if (!prev || (e.meaning || '').length > (prev.meaning || '').length) map.set(k, e);
      }
      const entries = [...map.values()];
      const raw = parts.map(x => x.raw).join('\n---HALF---\n');
      const json = { usage: parts.reduce((u, x) => ({ total_tokens: (u.total_tokens || 0) + ((x.usage && x.usage.total_tokens) || 0) }), {}) };

      await tbSavePageEntries(B, p, entries, 'siliconflow', 0.8);
      const saved = (await TB.entries(B.id, true)).filter(e => e.pageNo === n);
      saved.forEach(e => { e.vocabularyLayer = 'cognitive'; e.cognitiveSource = '书后认知词表'; e.bulkImportBatch = 'cognitive-pending'; });
      await TB.saveEntries(saved);
      p.pageType = 'cognitive_wordlist';
      p.ocrStatus = 'done'; p.ocrMethod = 'siliconflow';
      p.ocrRaw = raw.slice(0, 200000);
      p.entriesCount = saved.length;
      p.siliconflowMeta = { model: 'Qwen/Qwen3-VL-30B-A3B-Instruct', elapsedMs: 0, usage: json.usage || null, attempts: 1, pageType: 'cognitive_wordlist' };
      p.error = '';
      p.updatedAt = Date.now();
      await TB.savePage(p);
      perPage.push({ n, count: saved.length, usage: json.usage && json.usage.total_tokens });
      console.log('page', n, 'ok', saved.length);
    } catch (err) {
      failures.push({ n, error: err.message });
      console.log('page', n, 'FAIL', err.message);
    }
  }

  /* 批量导入主档（沿用可回滚的批量导入） */
  const cogEntries = (await TB.entries(B.id, true)).filter(e => e.vocabularyLayer === 'cognitive' && !e.confirmed);
  const log = await p1BulkImport(B, cogEntries, { note: '认知词表补录（独立分类）' });
  /* 给「只来自认知词表」的主档词打标，核心词不降级 */
  const words = STATE.words || [];
  const cogIds = new Set(cogEntries.map(e => e.id));
  let tagged = 0;
  for (const e of cogEntries) {
    const w = words.find(x => x.id === e.masterWordId); if (!w) continue;
    const srcs = (w.sources || []).filter(s => s.bookId === B.id);
    if (srcs.length && srcs.every(s => cogIds.has(s.entryId))) {
      w.vocabularyLayer = 'cognitive';
      w.category = Array.from(new Set([...(w.category || []), '教材：HY新版专四词汇8000·认知词表']));
      if (!w.tags || !w.tags.includes('认知词表')) w.tags = [...(w.tags || []), '认知词表'];
      await DB.put('words', w);
      tagged++;
    }
  }

  await TB.recount(B);
  const after = {
    words: (STATE.words || []).length,
    textbookWords: (STATE.words || []).filter(w => w.origin === 'textbook').length,
    cognitiveWords: (STATE.words || []).filter(w => w.vocabularyLayer === 'cognitive').length,
    studyDefault: (await TB.studyEntries(B.id)).length,
    studyWithCognitive: (await TB.studyEntries(B.id, { includeCognitive: true })).length,
    cognitiveEntries: (await TB.entries(B.id, true)).filter(e => e.vocabularyLayer === 'cognitive').length
  };

  return { batchId: log.batchId, perPage, failures, before, after, taggedWords: tagged, totalNew: perPage.reduce((s, x) => s + x.count, 0) };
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
    const ev = async (expr, timeout = 3600000) => {
      const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4000);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }
    const pages = (process.env.PAGES || '401,404,407,408,416,420,425,428').split(',').map(Number).filter(Boolean);
    const side = Number(process.env.SIDE || 1800);
    const split = process.env.SPLIT === '1';
    const out = await ev(`(${COGNITIVE.toString()})(${JSON.stringify(pages)}, ${side}, ${split})`, 3600000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), profile: PROFILE, ...out }, null, 1));
    try { await send('Browser.close'); } catch (e) { }
    process.exit(out.failures.length ? 1 : 0);
  } finally { chrome.kill(); }
})();
