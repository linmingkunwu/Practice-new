import fs from 'fs';
import path from 'path';

/* 跨页完整性专项整改：真实识别结果 + 边缘复核 + 词头标记 + 字段修正 一次性入库并读回
 *
 * 输入（全部为本批真实产出，无 mock）：
 *  - raw/pNNN.app-parsed.json        20 页真实 Gemini 解析结果
 *  - raw/pNNN.model-text.txt         每页原始模型文本
 *  - edge/raw/gNNN_NNN.parsed.json   17 组相邻页边缘复核解析结果
 *  - edge/edge-crops.json            裁切坐标（写入 page.edgeReview.regions）
 *  - ground-truth-batch20.json       人工核对的基线（只读，不修改）
 *
 * 原则：
 *  - 所有新词条 confirmed=false；不因模型返回完整 JSON 就视为人工通过
 *  - 边缘复核只在「候选词与上页末词条一致」时追加原文；其余留待人工
 *  - 可疑词头只标记，不删除
 *  - 字段修正先快照 originalFields，原始 OCR 永不丢失
 */

const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = 'E:/Git/english-vocab-lab/test-shots/batch20';
const OUT = path.join(ROOT, 'raw');
const EDGE = path.join(ROOT, 'edge');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const PAD = (n) => String(n).padStart(3, '0');

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const extract = JSON.parse(fs.readFileSync(path.join(ROOT, 'extract-meta.json'), 'utf8'));
const crops = JSON.parse(fs.readFileSync(path.join(EDGE, 'edge-crops.json'), 'utf8'));
const gt = JSON.parse(fs.readFileSync(path.join(ROOT, 'ground-truth-batch20.json'), 'utf8'));

const pages = [];
for (let pno = 6; pno <= 25; pno++) {
  const parsed = JSON.parse(fs.readFileSync(path.join(OUT, `p${PAD(pno)}.app-parsed.json`), 'utf8'));
  const raw = fs.readFileSync(path.join(OUT, `p${PAD(pno)}.model-text.txt`), 'utf8');
  const meta = manifest.pages[String(pno)] || {};
  const ex = extract.pages.find(x => x.page === pno) || {};
  pages.push({
    pageNo: pno, printedPage: parsed.printedPage != null ? parsed.printedPage : (pno - 5),
    width: ex.size ? ex.size[0] : null, height: ex.size ? ex.size[1] : null,
    raw, pageType: parsed.pageType, entries: parsed.entries || [],
    fragments: parsed.continuationFragments || [],
    usage: meta.usage || null, attempts: meta.attempts || null,
    elapsedMs: meta.elapsedMs || null, finishReason: meta.finishReason || '',
    imageSha256: meta.imageSha256 || '',
  });
}

// 边缘复核结果
const edges = [];
for (const pair of crops.pairs) {
  const k = `${PAD(pair.prev)}_${PAD(pair.cur)}`;
  const pf = path.join(EDGE, 'raw', `g${k}.parsed.json`);
  if (!fs.existsSync(pf)) continue;
  const parsed = JSON.parse(fs.readFileSync(pf, 'utf8'));
  let rawText = '';
  try { rawText = fs.readFileSync(path.join(EDGE, 'raw', `g${k}.model-text.txt`), 'utf8'); } catch (e) { }
  const em = (JSON.parse(fs.readFileSync(path.join(EDGE, 'edge-manifest.json'), 'utf8')).pairs || {})[`${pair.prev}-${pair.cur}`] || {};
  edges.push({
    prevPageNo: pair.prev, curPageNo: pair.cur, parsed, rawText,
    model: em.model || '', usage: em.usage || null,
    regions: pair.crops.map(c => ({ key: c.key, side: c.side, edge: c.edge, page: c.page, x: c.x, y: c.y, w: c.w, h: c.h, blank: !!c.blank, sha256: c.sha256 }))
  });
}

const payload = {
  book: {
    title: 'HY新版专四词汇8000（专项整改 p6–p25）', publisher: '华研外语', edition: '新版',
    isbn: '', level: '专四', description: '真实扫描 PDF 连续 20 页 Gemini 识别 + 跨页边缘复核结果；仅用于本轮整改验证，未做人工逐条确认。',
  },
  toc: [
    { id: 'toc-part-1', type: 'part', title: 'Part I 专四高频词汇', number: 'I', startPage: 6, endPage: null, order: 1 },
    { id: 'toc-l-1', type: 'lesson', title: 'Lesson 1', number: '1', startPage: 6, endPage: 18, partId: 'toc-part-1', tocPrintedPage: 1, order: 2, boundary: 'confirmed-by-header-p6' },
    { id: 'toc-l-2', type: 'lesson', title: 'Lesson 2', number: '2', startPage: 19, endPage: null, partId: 'toc-part-1', tocPrintedPage: 14, order: 3, boundary: 'start-confirmed-by-header-p19;end-unconfirmed' },
  ],
  pages, edges,
  fixTargets: gt.meaningContaminated.concat(['19|reject'])
};

/* 音标/词性专项：核对结论来自 ipa-pos-verified.json（逐张回看原书页面裁切图后人工判读）。
 * 只有 confirmed_error 才改字段，且一律先快照 originalFields；system_normalization 与
 * baseline_wrong 只做标记，不动模型输出值。 */
const ipaVerified = JSON.parse(fs.readFileSync(path.join(ROOT, 'ipa-pos-verified.json'), 'utf8'));
const IPA_PATCH = {
  '11|license/-ence': {
    patch: { phonetic: '/ˈlaɪsəns/', pos: 'n. / vt.' },
    note: '原书 p11 左栏印 /ˈlaɪsəns/，两个义项分别为 n. 与 vt.；模型漏 ə 且漏 vt.',
  },
  '13|essential': {
    patch: { phonetic: '/ɪˈsenʃəl/' },
    note: '原书 p13 右栏印 /i\'senʃəl/（旧式小写 i）；模型输出拉丁大写 I，改为规范 IPA ɪ，原书形态见 phoneticOriginalBook',
  },
  '19|reject': {
    patch: {
      phonetic: '/rɪˈdʒekt/ vt. /riːdʒekt/ n.',
      phoneticVariants: [{ phonetic: '/rɪˈdʒekt/', pos: 'vt.' }, { phonetic: '/riːdʒekt/', pos: 'n.' }],
    },
    note: '原书 p19 左栏名词读音为 /ri:dʒekt/（长音 i:），模型第二个读音复制了动词读音，丢失名动异读对立',
  },
  '21|associate': {
    patch: {
      phonetic: '/əˈsəʊʃieɪt/ v. /əˈsəʊʃɪɪt/ n. / a.',
      pos: 'v. / n. / a.',
      phoneticVariants: [
        { phonetic: '/əˈsəʊʃieɪt/', pos: 'v.' },
        { phonetic: '/əˈsəʊʃɪɪt/', pos: 'n.' },
        { phonetic: '/əˈsəʊʃɪɪt/', pos: 'a.' },
      ],
    },
    note: '原书 p21 右栏第二读音 /ə\'səʊʃɪɪt/（词尾 -ate 读 /ɪt/），模型写成 /əˈsəʊʃɪət/；原书还有 a. 副的（associate editor），模型漏 a.',
  },
  '23|conscious': {
    patch: { meaning: '意识到的' },
    note: '原书释义为「意识到的」，模型输出病句「意识到别的」；a. 词性与「有意的」义项印在 p24 页首，属跨页续接（见 crossPageContinuations）',
  },
  '7|refrain': {
    patch: { meaning: '抑制，戒除' },
    note: '原书 p7 右栏释义为「抑制，戒除」，模型只留「戒除」；模型词性 vi. 与原书一致，基线所称「书中为 vt.」属基线误判（vt. 属于上一词条 restrain）',
  },
};
const BOOK_PHONETIC = {
  '9|uncover': "/ʌn'kʌvə/",
  '13|acquire': "/ə'kwaɪə/",
  '20|moreover': "/mɔ:r'əʊvə/",
};
const BASELINE_CLAIM = {
  '7|refrain': '人工基线称「书中为 vt.，模型给出 vi.」',
  '24|irritate': '人工基线称「书中为 /ˈɪrɪteɪt/，第二个 ɪ 被写成 i」',
};
payload.ipaFixes = ipaVerified.items.map(it => {
  const key = it.page + '|' + it.word;
  const p = IPA_PATCH[key];
  return {
    page: it.page, word: it.word, verdict: it.verdict, crop: it.crop,
    book: it.book, note: it.evidence || '',
    patch: p ? p.patch : null,
    bookPhonetic: BOOK_PHONETIC[key] || '',
    baselineClaim: BASELINE_CLAIM[key] || it.baselineClaim || '',
  };
}).filter(x => x.verdict === 'confirmed_error' ? !!x.patch : true);

const list = await (await fetch(BASE + '/json/list')).json();
const target = list.find(t => t.type === 'page');
if (!target) { console.error('no page target'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(4000);

const blob = JSON.stringify(payload);
await ev(`window.__PAY=''`);
for (let i = 0; i < blob.length; i += 200000) {
  await ev(`window.__PAY += ${JSON.stringify(blob.slice(i, i + 200000))}`);
}
console.log('payload chars', blob.length);

const result = await ev(`(async () => {
  const P = JSON.parse(window.__PAY);
  const book = await TB.createBook(P.book);
  book.toc = P.toc;
  book.lessonStatus = 'toc';
  book.pageCount = P.pages.length;
  await TB.saveBook(book);

  // 1) 逐页入库 + 既有跨页/跨栏处理（保持原逻辑不变）
  const crossPage = [];
  let prevNo = null;
  for (const p of P.pages) {
    const page = {
      id: TB.newId('page'), bookId: book.id, pageNo: p.pageNo, printedPage: p.printedPage,
      width: p.width, height: p.height, hasText: false, hasImage: false,
      ocrStatus: 'done', ocrMethod: 'gemini', ocrRaw: p.raw, geminiRawFull: p.raw,
      pageType: p.pageType, entriesCount: p.entries.length,
      continuationFragments: p.fragments,
      geminiMeta: { model: 'gemini-3.5-flash-lite', usage: p.usage, attempts: p.attempts, elapsedMs: p.elapsedMs, pageType: p.pageType, finishReason: p.finishReason, imageSha256: p.imageSha256 },
      confidence: p.entries.length ? p.entries.reduce((a, e) => a + (e.confidence || 0), 0) / p.entries.length : 0,
      createdAt: Date.now(), updatedAt: Date.now()
    };
    await TB.savePage(page);
    await tbSavePageEntries(book, page, p.entries, 'gemini', null);
    const cr = await tbResolveCrossPage(book, prevNo, page.pageNo, p.fragments);
    if (cr && (cr.merged || cr.fragmentMerged || cr.pending)) crossPage.push({ from: prevNo, to: p.pageNo, ...cr });
    prevNo = p.pageNo;
  }

  // 2) 逐组应用边缘复核（只挂接候选词与上页末词条一致者）
  const edgeApplied = [];
  for (const ed of P.edges) {
    const page = (await TB.pages(book.id)).find(x => x.pageNo === ed.curPageNo);
    if (!page) continue;
    const r = await tbApplyEdgeReview(book, ed, ed.parsed, { model: ed.model, usage: ed.usage, raw: ed.rawText });
    edgeApplied.push({ from: ed.prevPageNo, to: ed.curPageNo, ...r, counts: ed.parsed.counts });
  }

  // 3) 可疑词头标记（不删除）
  const suspect = await tbMarkSuspectHeadwords(book, 23);

  // 4) 字段污染：结构化拆分建议 + 进入人工校对（原始快照保留）
  const fixApplied = [];
  for (const t of P.fixTargets) {
    const [pno, w] = t.split('|');
    const entries = await TB.entries(book.id);
    const e = entries.find(x => String(x.pageNo) === String(pno) && (x.word || '') === w);
    if (!e) { fixApplied.push({ target: t, ok: false, reason: 'entry-not-found' }); continue; }
    const sib = entries.filter(x => x.pageNo === e.pageNo);
    const issues = tbFieldIssues(e, { siblings: sib });
    const sug = tbSuggestFieldSplit(e);
    if (Object.keys(sug).length) {
      await tbApplyFieldFix(e, sug, { status: 'pending', source: 'auto-split', note: '结构化拆分建议，待人工确认' });
      fixApplied.push({ target: t, ok: true, mode: 'auto-split', issues: issues.map(i => i.type), suggested: { phonetic: sug.phonetic, pos: sug.pos, exampleTranslation: (sug.exampleTranslation || '').slice(0, 60) } });
    } else {
      // 没有可自动拆分的结构，也必须先快照原始 OCR，再进入人工校对
      tbSnapshotOriginalFields(e);
      e.fieldFixStatus = 'pending';
      e.fieldFixNote = '检测到字段问题，需人工修正';
      e.needsReview = true;
      e.updatedAt = Date.now();
      await DB.put('bookentries', e);
      fixApplied.push({ target: t, ok: true, mode: 'manual-required', issues: issues.map(i => i.type) });
    }
  }

  // 5) 音标/词性专项：依据原始页面图像逐项核对结论修正（原始值快照保留，不覆盖原始 OCR）
  const ipaFix = [];
  const allEntries = () => TB.entries(book.id);
  for (const it of P.ipaFixes) {
    const list = await allEntries();
    const e = list.find(x => String(x.pageNo) === String(it.page) && (x.word || '') === it.word);
    if (!e) { ipaFix.push({ target: it.page + '|' + it.word, ok: false, reason: 'entry-not-found' }); continue; }
    e.ipaVerified = { verdict: it.verdict, book: it.book, note: it.note, crop: it.crop, at: Date.now(), by: 'agent-page-image-review' };
    const modes = [];
    // 字段修正与判定类别正交：只要原图证据支持，就写入 correctedFields（原始值快照保留）
    if (it.patch) {
      await tbApplyFieldFix(e, it.patch, { status: 'pending', source: 'page-image-verification', note: it.note });
      e.ipaVerified.applied = Object.keys(it.patch);
      modes.push('corrected');
    }
    if (it.verdict === 'system_normalization') {
      e.phoneticOriginalBook = it.bookPhonetic || '';
      e.phoneticSystemDiff = 'optional-r-added';
      e.needsReview = true;
      modes.push('normalization-marked');
    } else if (it.verdict === 'baseline_wrong') {
      e.baselineCorrection = { claim: it.baselineClaim, evidence: it.note, at: Date.now(), by: 'agent-page-image-review' };
      modes.push('baseline-corrected');
    } else if (it.verdict === 'cross_page_attribution') {
      e.posFromNextPage = true;
      e.needsReview = true;
      modes.push('cross-page-attribution');
    } else if (it.verdict === 'false_positive') {
      modes.push('false-positive');
    }
    e.regressionNote = (e.regressionNote ? e.regressionNote + ' | ' : '') + 'ipa-pos-audit:' + it.verdict;
    e.updatedAt = Date.now();
    await DB.put('bookentries', e);
    ipaFix.push({ target: it.page + '|' + it.word, ok: true, mode: modes.join('+'), verdict: it.verdict, applied: it.patch || null, mainFieldChanged: !!it.patch, original: e.originalFields || null });
  }

  await TB.recount(book);
  const entries = await TB.entries(book.id, true);
  const pagesOut = await TB.pages(book.id, true);
  return {
    bookId: book.id,
    stats: book.stats,
    crossPage, edgeApplied, suspect, fixApplied, ipaFix,
    pages: pagesOut.map(p => ({
      pageNo: p.pageNo, printedPage: p.printedPage, entriesCount: p.entriesCount,
      ocrStatus: p.ocrStatus, hasRaw: !!p.geminiRawFull,
      frags: (p.continuationFragments || []).length,
      unassigned: (p.continuationFragments || []).filter(f => f.unassigned).length,
      edgeReview: p.edgeReview ? { prevPageNo: p.edgeReview.prevPageNo, curPageNo: p.edgeReview.curPageNo, applied: p.edgeReview.applied, pending: p.edgeReview.pending, tokens: p.edgeReview.usage && p.edgeReview.usage.totalTokenCount } : null
    })),
    entries: entries.map(e => ({
      id: e.id, word: e.word, pageNo: e.pageNo, printedPage: e.printedPage, column: e.column,
      originalOrder: e.originalOrder, order: e.order, lessonId: e.lessonId, lessonTitle: e.lessonTitle,
      partId: e.partId, partTitle: e.partTitle, provenance: e.provenance, confirmed: e.confirmed,
      needsReview: e.needsReview, notEntry: !!e.notEntry,
      suspectHeadword: !!e.suspectHeadword, headwordReasons: e.headwordReasons || null,
      crossPagePages: e.crossPagePages || null, crossPageMerged: !!e.crossPageMerged,
      crossPageContinuations: e.crossPageContinuations || null,
      crossColumnContinued: !!e.crossColumnContinued,
      fieldFixStatus: e.fieldFixStatus || '', fieldIssuesDetected: (tbFieldIssues(e, { siblings: entries.filter(x => x.pageNo === e.pageNo) }) || []).map(i => i.type),
      originalFields: e.originalFields || null, correctedFields: e.correctedFields || null,
      phoneticVariants: e.phoneticVariants || null,
      ipaVerified: e.ipaVerified || null,
      phoneticOriginalBook: e.phoneticOriginalBook || '',
      phoneticSystemDiff: e.phoneticSystemDiff || '',
      baselineCorrection: e.baselineCorrection || null,
      meaning: e.meaning, phonetic: e.phonetic, pos: e.pos, definition: e.definition,
      example: e.example, exampleTranslation: e.exampleTranslation || ''
    }))
  };
})()`);

fs.writeFileSync(path.join(ROOT, 'rectify-readback.json'), JSON.stringify(result, null, 1));

/* ---------------- 校验 ---------------- */
const checks = [];
const ck = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });
const entries = result.entries || [];
const pagesOut = result.pages || [];
const byPage = {};
entries.forEach(e => { (byPage[e.pageNo] = byPage[e.pageNo] || []).push(e); });

ck('词条总数与本批解析总数一致（不增不减）', entries.length === pages.reduce((a, p) => a + p.entries.length, 0), `${entries.length} vs ${pages.reduce((a, p) => a + p.entries.length, 0)}`);
ck('全部 confirmed=false（不自动标记人工通过）', entries.every(e => e.confirmed === false), entries.filter(e => e.confirmed).length);
ck('全部 provenance=gemini', entries.every(e => e.provenance === 'gemini'), [...new Set(entries.map(e => e.provenance))].join(','));
ck('147 个真实词条仍在（误识别 awake 未删除）', entries.length === 148 && entries.some(e => e.word === 'awake'), entries.length);
ck('每条都有 PDF 页码/原书页码/栏位/原书顺序', entries.every(e => e.pageNo >= 6 && e.pageNo <= 25 && Number.isFinite(e.printedPage) && ['left', 'right', 'single'].includes(e.column) && Number.isFinite(e.originalOrder)), '');
ck('每条都有 Lesson / Part 归属', entries.every(e => !!e.lessonTitle && !!e.partTitle), entries.filter(e => !e.lessonTitle).length);
const l1 = entries.filter(e => e.pageNo >= 6 && e.pageNo <= 18);
const l2 = entries.filter(e => e.pageNo >= 19 && e.pageNo <= 25);
ck('p6–p18 归 Lesson 1、p19–p25 归 Lesson 2', l1.length > 0 && l2.length > 0 && l1.every(e => e.lessonTitle === 'Lesson 1') && l2.every(e => e.lessonTitle === 'Lesson 2'), '');
ck('20 页原始 OCR 全文均保存', pagesOut.filter(p => p.hasRaw).length === 20, pagesOut.filter(p => p.hasRaw).length);
ck('未分配片段未丢失（p21:1 + p23:6 = 7）', pagesOut.reduce((a, p) => a + p.unassigned, 0) === 7, pagesOut.reduce((a, p) => a + p.unassigned, 0));
ck('17 组边缘复核结果已入库', pagesOut.filter(p => p.edgeReview).length === 17, pagesOut.filter(p => p.edgeReview).length);

const edge = result.edgeApplied || [];
const appliedPairs = edge.filter(x => x.applied > 0).map(x => `${x.from}->${x.to}:${x.applied}`);
ck('边缘复核已真实挂接续接原文（≥7 组）', appliedPairs.length >= 7, appliedPairs.join(','));

// 7 处原遗漏：修复后每个上页末词条都应带 crossPageContinuations
const missing7 = [[6, 'entail'], [8, 'bonus'], [9, 'resign'], [11, 'rehearsal'], [14, 'owing'], [19, 'infinite'], [22, 'distinguish']];
const recovered = [];
for (const [pno, word] of missing7) {
  const e = (byPage[pno] || []).find(x => x.word === word);
  const ok = !!(e && Array.isArray(e.crossPageContinuations) && e.crossPageContinuations.length);
  recovered.push({ page: pno, word, ok, text: ok ? String(e.crossPageContinuations[0].text).slice(0, 40) : '' });
}
ck('7 处原遗漏全部取回真实续接文本或明确留待人工', recovered.every(x => x.ok), recovered);

// 4 处原本正确的跨页合并不能被破坏
const keep4 = [[13, 'essential'], [15, 'smuggle'], [21, 'distinction'], [24, 'apply']];
const keptOk = keep4.map(([pno, word]) => {
  const e = (byPage[pno] || []).find(x => x.word === word);
  return { page: pno, word, ok: !!(e && (e.crossPageMerged || (e.crossPageContinuations || []).length)) };
});
ck('4 处原正确跨页合并未被破坏', keptOk.every(x => x.ok), keptOk);

// 4 处页内跨栏合并
const cc = [[11, 'objection'], [13, 'respectable'], [15, 'feast'], [21, 'comparative']];
const ccOk = cc.map(([pno, word]) => {
  const e = (byPage[pno] || []).find(x => x.word === word);
  return { page: pno, word, ok: !!(e && e.crossColumnContinued) };
});
ck('4 处页内跨栏合并未被破坏', ccOk.every(x => x.ok), ccOk);

// awake：不再被当已确认词条，但也未删除
const awake = entries.find(e => e.word === 'awake');
ck('p23 awake 未被删除', !!awake, awake ? awake.pageNo : null);
ck('p23 awake 标为可疑词头且未确认', !!(awake && awake.suspectHeadword && awake.confirmed === false && !awake.headwordVerdict), awake ? { suspect: awake.suspectHeadword, confirmed: awake.confirmed, reasons: awake.headwordReasons } : null);

// 字段污染：9 条有原始快照 + 修正状态
const fixTargets = gt.meaningContaminated.concat(['19|reject']);
const fixOk = fixTargets.map(t => {
  const [pno, w] = t.split('|');
  const e = (byPage[+pno] || []).find(x => x.word === w);
  return { target: t, ok: !!(e && e.originalFields && e.fieldFixStatus), status: e && e.fieldFixStatus, hasOrig: !!(e && e.originalFields) };
});
ck('9 条字段污染均有原始快照且进入修正/人工状态', fixOk.every(x => x.ok), fixOk);

// 原书顺序不变（栏位→原书序非递减）
const orderBad = [];
for (const p of Object.keys(byPage).map(Number).sort((a, b) => a - b)) {
  const RANK = { left: 0, single: 1, right: 2 };
  let prev = [-1, -1];
  byPage[p].slice().sort((a, b) => a.order - b.order).forEach(e => {
    const cur = [RANK[e.column] == null ? 1 : RANK[e.column], e.originalOrder || 0];
    if (cur[0] < prev[0] || (cur[0] === prev[0] && cur[1] < prev[1])) orderBad.push({ page: p, word: e.word });
    prev = cur;
  });
}
ck('原书顺序（左→右、栏内序）不变', orderBad.length === 0, orderBad.slice(0, 5));

/* ---------------- 音标/词性专项校验 ---------------- */
const ipaFix = result.ipaFix || [];
const findE = (p, w) => (byPage[p] || []).find(x => x.word === w);
const ipaOf = (p, w) => { const e = findE(p, w); return e || null; };

const ce = [['11', 'license/-ence'], ['13', 'essential'], ['19', 'reject'], ['21', 'associate'], ['23', 'conscious'], ['7', 'refrain']];
const ceOk = ce.map(([p, w]) => {
  const e = ipaOf(+p, w);
  return { target: p + '|' + w, ok: !!(e && e.originalFields && e.correctedFields && Object.keys(e.correctedFields).length && e.fieldFixStatus === 'pending'), status: e && e.fieldFixStatus, corrected: e && e.correctedFields };
});
ck('6 条确认错误已写入 correctedFields 且 status=pending（待人工确认）', ceOk.every(x => x.ok), ceOk.filter(x => !x.ok));

const snapOk = ce.map(([p, w]) => {
  const e = ipaOf(+p, w);
  return { target: p + '|' + w, ok: !!(e && e.originalFields && typeof e.originalFields.phonetic === 'string'), orig: e && e.originalFields && e.originalFields.phonetic };
});
ck('原始 OCR 字段快照完整保留（未被覆盖）', snapOk.every(x => x.ok), snapOk.map(x => x.target + ':' + x.orig));

const lic = ipaOf(11, 'license/-ence');
ck('license/-ence 修正为 /ˈlaɪsəns/ + n./vt.', !!(lic && lic.phonetic === '/ˈlaɪsəns/' && lic.pos === 'n. / vt.'), lic && [lic.phonetic, lic.pos]);
const ess = ipaOf(13, 'essential');
ck('essential 不再含拉丁大写 I', !!(ess && !/[A-Z]/.test(ess.phonetic) && ess.phonetic === '/ɪˈsenʃəl/'), ess && ess.phonetic);
const rej = ipaOf(19, 'reject');
ck('reject 名词读音恢复长音 i:', !!(rej && Array.isArray(rej.phoneticVariants) && rej.phoneticVariants.some(v => /riːdʒekt/.test(v.phonetic) && v.pos === 'n.')), rej && rej.phoneticVariants);
const ass = ipaOf(21, 'associate');
ck('associate 补齐第三词性 a. 且第二读音词尾为 /ɪɪt/', !!(ass && /a\./.test(ass.pos) && Array.isArray(ass.phoneticVariants) && ass.phoneticVariants.some(v => /ɪɪt/.test(v.phonetic))), ass && [ass.pos, ass.phoneticVariants]);
const con = ipaOf(23, 'conscious');
ck('conscious 释义病句已改正（意识到的）', !!(con && con.meaning === '意识到的'), con && con.meaning);

const norm = [['9', 'uncover'], ['13', 'acquire'], ['20', 'moreover']];
const normOk = norm.map(([p, w]) => { const e = ipaOf(+p, w); return { target: p + '|' + w, ok: !!(e && e.phoneticSystemDiff === 'optional-r-added' && e.phoneticOriginalBook), diff: e && e.phoneticSystemDiff }; });
ck('3 条可选 (r) 体系差异只标记、不改模型值，并保留原书形态', normOk.every(x => x.ok), normOk);

const bl = [['7', 'refrain'], ['24', 'irritate']];
const blOk = bl.map(([p, w]) => { const e = ipaOf(+p, w); return { target: p + '|' + w, ok: !!(e && e.baselineCorrection), claim: e && e.baselineCorrection && e.baselineCorrection.claim }; });
ck('2 条基线误判已留痕纠错（不据此改模型值）', blOk.every(x => x.ok), blOk);
const irr = ipaOf(24, 'irritate');
ck('irritate 音标未被改动（基线误判，原书即 /ˈɪriteɪt/）', !!(irr && irr.phonetic === '/ˈɪriteɪt/' && !irr.correctedFields), irr && [irr.phonetic, irr.correctedFields]);

const sep = ipaOf(22, 'separate');
ck('separate 判定规则误报，字段未被改动', !!(sep && sep.phonetic === '/ˈsepərət/ a. /ˈsepəreɪt/ v.' && !sep.correctedFields), sep && sep.phonetic);


console.log('\nRECTIFY CHECKS');
for (const c of checks) console.log(' ', c.ok ? 'PASS' : 'FAIL', c.name, '=>', JSON.stringify(c.detail).slice(0, 220));
console.log('\nedgeApplied', JSON.stringify(edge.map(x => ({ p: x.from + '->' + x.to, applied: x.applied, pending: x.pending, tail: x.tailWord })), null, 0));
console.log('suspect', JSON.stringify(result.suspect));
console.log('fixApplied', JSON.stringify(result.fixApplied));
console.log('ipaFix', JSON.stringify(ipaFix));
console.log('stats', JSON.stringify(result.stats));
fs.writeFileSync(path.join(ROOT, 'rectify-checks.json'), JSON.stringify({ checks, pass: checks.filter(c => c.ok).length, total: checks.length }, null, 1));
try { if (!process.env.NO_CLOSE) await send('Browser.close'); } catch (e) { }
process.exit(checks.every(c => c.ok) ? 0 : 1);
