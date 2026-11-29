import fs from 'fs';
const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(BASE + '/json/list')).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errs = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const p = pend.get(m.id); pend.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') {
    errs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id; pend.set(i, { resolve, reject });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};

await send('Runtime.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(3000);

// 说明：以下 JSON 是解析器单元测试的输入样本，不是任何 OCR 结果，也不用于计算识别准确率。
const e = (o) => Object.assign({
  pageNumber: 6, printedPageNumber: 1, lesson: null, part: null, column: 'left', originalOrder: 1,
  word: '', phonetic: null, partOfSpeech: null, englishDefinition: null, chineseMeaning: null,
  example: null, mnemonic: null, derivatives: null, confidence: 0.9, needsReview: false
}, o);

const case1 = {
  pageNumber: 6, printedPageNumber: 1, pageType: 'vocabulary_lesson', layout: 'double',
  headings: ['Part I 核心词汇', 'Lesson 1'],
  entries: [
    e({ column: 'right', originalOrder: 4, word: 'entail', phonetic: '/ɪnˈteɪl/', partOfSpeech: 'vt.', englishDefinition: 'to involve sth. as a necessary part or result', chineseMeaning: '使承担，需要', mnemonic: 'en(into)+tail(切割)', confidence: 0.86, lesson: 'Lesson 1', part: 'Part I 核心词汇' }),
    e({ column: 'left', originalOrder: 1, word: 'accomplish', phonetic: '/əˈkʌmplɪʃ/', partOfSpeech: 'vt.', englishDefinition: 'to succeed in doing sth.', chineseMeaning: '完成，实现', example: 'Are you content to be a person who will never accomplish anything?', derivatives: 'accomplished a. 实现的', confidence: 0.93, lesson: 'Lesson 1', part: 'Part I 核心词汇' }),
    e({ column: 'left', originalOrder: 2, word: 'frustrate', phonetic: null, partOfSpeech: 'vt.', englishDefinition: 'to cause feelings of discouragement', chineseMeaning: '使沮丧；挫败', confidence: 0.78, lesson: 'Lesson 1' }),
    e({ column: 'left', originalOrder: 3, word: 'disrupt', phonetic: '/dɪsˈrʌpt/', partOfSpeech: 'vt.', englishDefinition: 'to cause sth. to be unable to continue in the normal way', chineseMeaning: '使中断，扰乱', mnemonic: 'dis(apart)+rupt(断裂)', confidence: 0.88, lesson: 'Lesson 1', continuesToNextColumn: true }),
    e({ column: 'right', originalOrder: 5, word: 'disrupt', phonetic: '/dɪsˈrʌpt/', partOfSpeech: 'vt.', englishDefinition: '(duplicate row)', chineseMeaning: '使中断', confidence: 0.8, needsReview: true })
  ], toc: [], continuation: { firstEntryContinuesFromPrevious: false, lastEntryContinuesToNextPage: false }
};
const case2 = {
  pageNumber: 50, pageType: 'exam_exercise', entries: [
    e({ word: 'whatever', partOfSpeech: 'pron.', chineseMeaning: '无论什么', phonetic: null })
  ], toc: []
};
const case3 = {
  pageNumber: 4, pageType: 'toc', entries: [],
  toc: [
    { type: 'part', title: 'Part I 核心词汇', number: '1', printedPage: 1 },
    { type: 'lesson', title: 'Lesson 1', number: '1', printedPage: 1 }
  ]
};
const case4 = {
  pageNumber: 6,
  entries: [{ word: 'abandon', phonetic: '/əˈbændən/', pos: 'v.', meaning: '放弃', confidence: 0.9 }]
};
// 去重作用域：同词但不同页 / 不同 Lesson / 不同教材，必须各自保留
const case5 = {
  pageNumber: 6, pageType: 'vocabulary_lesson', entries: [
    e({ word: 'abandon', pageNumber: 6, lesson: 'Lesson 1', column: 'left', originalOrder: 1, phonetic: '/əˈbændən/', partOfSpeech: 'vt.', chineseMeaning: '放弃（L1）' }),
    e({ word: 'abandon', pageNumber: 19, lesson: 'Lesson 2', column: 'left', originalOrder: 1, phonetic: '/əˈbændən/', partOfSpeech: 'vt.', chineseMeaning: '放弃（L2）' })
  ]
};
// 页首续接片段：被判定非词头但标记 continuesFromPrevious，必须保留为片段而不是词条
const case6 = {
  pageNumber: 25, pageType: 'vocabulary_lesson', entries: [
    e({ word: 'up to your face', column: 'left', originalOrder: 1, phonetic: null, partOfSpeech: null, chineseMeaning: null, confidence: 0.4, continuesFromPrevious: true }),
    e({ word: 'applicable', column: 'left', originalOrder: 2, phonetic: '/ˈæplɪkəbl/', partOfSpeech: 'a.', chineseMeaning: '可应用的' })
  ]
};
// p23 型：模型把同一词条的多段释义输出成 word=null 的条目，且没有续接标记。
// 这些不是词条，但含真实英文/中文释义，不能静默丢弃：应原样保留并标 unassigned，
// 不猜测归属、不建词条、也不挂接到跨栏/跨页合并。
const case7 = {
  pageNumber: 23, pageType: 'vocabulary_lesson', entries: [
    e({ word: 'considerable', column: 'left', originalOrder: 1, phonetic: '/kənˈsɪdərəbl/', partOfSpeech: 'a.', chineseMeaning: '相当大的' }),
    e({ word: null, column: 'left', originalOrder: 2, chineseMeaning: '② 重要的', example: 'a considerable amount of money', confidence: 0.5 }),
    e({ word: null, column: 'right', originalOrder: 3, englishDefinition: 'fairly large in amount', confidence: 0.5 }),
    e({ word: 'considerate', column: 'right', originalOrder: 4, phonetic: '/kənˈsɪdərət/', partOfSpeech: 'a.', chineseMeaning: '体贴的' })
  ]
};

const out = await ev(`(() => {
  const c1 = tbParseOcrJson(${JSON.stringify(JSON.stringify(case1))}, 6, {});
  const c2 = tbParseOcrJson(${JSON.stringify(JSON.stringify(case2))}, 50, {});
  const c3 = tbParseOcrJson(${JSON.stringify(JSON.stringify(case3))}, 4, {});
  const c4 = tbParseOcrJson(${JSON.stringify(JSON.stringify(case4))}, 6, {});
  const c5 = tbParseOcrJson(${JSON.stringify(JSON.stringify(case5))}, 6, {});
  const c6 = tbParseOcrJson(${JSON.stringify(JSON.stringify(case6))}, 25, {});
  const c7 = tbParseOcrJson(${JSON.stringify(JSON.stringify(case7))}, 23, {});
  const toc = tbTocFromAi({ id: 'b1' }, c3.toc, { pageNo: 4 });
  const p = tbOcrPrompt();
  const pick = (x) => x ? ({ word: x.word, column: x.column, phonetic: x.phonetic, pos: x.pos, meaning: x.meaning, definition: x.definition, example: x.example, mnemonic: x.mnemonic, derivatives: x.derivatives, confidence: x.confidence, modelConfidence: x.modelConfidence, needsReview: x.needsReview, nullFields: x.nullFields, continuesToNextColumn: x.continuesToNextColumn, lessonFromModel: x.lessonFromModel, printedPage: x.printedPage, originalOrder: x.originalOrder, order: x.order }) : null;
  return {
    promptLen: p.length,
    promptKeys: ['pageType','partOfSpeech','continuesToNextColumn','vocabulary_lesson','originalOrder','chineseMeaning','englishDefinition','needsReview','continuesToNextPage'].filter(k => p.includes(k)),
    c1: { count: c1.entries.length, dup: c1.duplicatesRemoved, noWord: c1.noWordSkipped, printedPage: c1.printedPage, pageType: c1.pageType, cols: c1.entries.map(x => x.column), words: c1.entries.map(x => x.word), first: pick(c1.entries[0]), disrupt: pick(c1.entries.find(x => x.word === 'disrupt')), frustrate: pick(c1.entries.find(x => x.word === 'frustrate')) },
    c2: { count: c2.entries.length, pageType: c2.pageType },
    c3: { count: c3.entries.length, toc: c3.toc.length, pageType: c3.pageType },
    c4: { count: c4.entries.length, pageType: c4.pageType, word: c4.entries[0] && c4.entries[0].word, pos: c4.entries[0] && c4.entries[0].pos },
    c5: { count: c5.entries.length, dup: c5.duplicatesRemoved, contextKept: c5.contextKept, words: c5.entries.map(x => x.word), lessons: c5.entries.map(x => x.lessonFromModel) },
    c6: { count: c6.entries.length, words: c6.entries.map(x => x.word), frags: (c6.continuationFragments || []).length, fragWord: (c6.continuationFragments || [])[0] && c6.continuationFragments[0].word, rejected: c6.rejected.length },
    c7: { count: c7.entries.length, words: c7.entries.map(x => x.word), noWord: c7.noWordSkipped,
          frags: (c7.continuationFragments || []).length, unassignedCount: c7.unassignedFragmentCount,
          unassignedFlags: (c7.continuationFragments || []).map(f => !!f.unassigned),
          fragTexts: (c7.continuationFragments || []).map(f => (f.meaning || f.definition || f.example || '').slice(0, 40)),
          contPrevFlags: (c7.continuationFragments || []).map(f => !!f.continuesFromPrevious),
          rejected: c7.rejected.map(r => r.reason) },
    tocMapped: toc.map(t => ({ type: t.type, title: t.title, startPage: t.startPage, tocPrintedPage: t.tocPrintedPage }))
  };
})()`);

const checks = [];
const ck = (name, cond, detail) => checks.push({ name, ok: !!cond, detail });

ck('prompt 长度 > 1500', out.promptLen > 1500, out.promptLen);
ck('prompt 含全部关键规则', out.promptKeys.length === 9, out.promptKeys.join(','));
ck('双栏乱序被按 left→right 重排', JSON.stringify(out.c1.cols) === JSON.stringify(['left', 'left', 'left', 'right']), out.c1.cols.join(','));
ck('第一个词条是 accomplish', out.c1.words[0] === 'accomplish', out.c1.words.join(','));
ck('重复词条被去除（duplicatesRemoved=1）', out.c1.dup === 1, out.c1.dup);
ck('去重后剩 4 条', out.c1.count === 4, out.c1.count);
ck('printedPage 映射为 1', out.c1.printedPage === 1, out.c1.printedPage);
ck('16 字段映射：pos/meaning/definition/example/derivatives', out.c1.first.pos === 'vt.' && out.c1.first.meaning === '完成，实现' && out.c1.first.definition.includes('succeed') && out.c1.first.example.includes('accomplish') && out.c1.first.derivatives.includes('accomplished'), JSON.stringify(out.c1.first));
ck('modelConfidence 与 confidence 分离记录', out.c1.first.modelConfidence === 0.93, out.c1.first.modelConfidence);
ck('缺音标记为 nullFields 且 needsReview=true', out.c1.frustrate.nullFields.includes('phonetic') && out.c1.frustrate.needsReview === true && out.c1.frustrate.phonetic === '', JSON.stringify({ nf: out.c1.frustrate.nullFields, nr: out.c1.frustrate.needsReview }));
ck('跨栏词条 continuesToNextColumn 且 needsReview', out.c1.disrupt.continuesToNextColumn === true && out.c1.disrupt.needsReview === true, out.c1.disrupt.continuesToNextColumn);
ck('lessonFromModel 保留模型课程名', out.c1.first.lessonFromModel === 'Lesson 1', out.c1.first.lessonFromModel);
ck('考试练习页 entries 为空', out.c2.count === 0 && out.c2.pageType === 'exam_exercise', JSON.stringify(out.c2));
ck('目录页 entries 为空且 toc=2', out.c3.count === 0 && out.c3.toc === 2, JSON.stringify(out.c3));
ck('目录无 PDF 页映射时 startPage 留空（不虚构）', out.tocMapped[0].startPage === null && out.tocMapped[0].tocPrintedPage === 1, JSON.stringify(out.tocMapped[0]));
ck('旧版桥接 JSON 兼容', out.c4.count === 1 && out.c4.pageType === 'vocabulary_lesson' && out.c4.word === 'abandon' && out.c4.pos === 'v.', JSON.stringify(out.c4));
ck('不同页/不同 Lesson 同词不被合并（保留 2 条）', out.c5.count === 2 && out.c5.dup === 0, JSON.stringify(out.c5));
ck('跨课程去重保留原书来源（lesson 各自保留）', out.c5.lessons.includes('Lesson 1') && out.c5.lessons.includes('Lesson 2'), JSON.stringify(out.c5.lessons));
ck('页首续接片段不被当成词条但被保留', out.c6.count === 1 && out.c6.words[0] === 'applicable' && out.c6.frags === 1 && out.c6.fragWord === 'up to your face', JSON.stringify(out.c6));
ck('p23 型无词头释义分段不新建词条', out.c7.count === 2 && out.c7.words.join(',') === 'considerable,considerate', JSON.stringify(out.c7));
ck('无词头分段不静默丢弃：noWordSkipped=0 且原样保留', out.c7.noWord === 0 && out.c7.frags === 2 && out.c7.unassignedCount === 2 && out.c7.unassignedFlags.every(Boolean) && out.c7.rejected.filter(r => r === 'unassigned-fragment').length === 2, JSON.stringify(out.c7));
ck('unassigned 片段保留释义原文且不带续接标记（不会被误挂接）', out.c7.contPrevFlags.every(f => f === false) && out.c7.fragTexts.some(t => t.includes('重要的')) && out.c7.fragTexts.some(t => t.includes('fairly large')), JSON.stringify(out.c7));

const pass = checks.filter(c => c.ok).length;
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/gemini-parse-test.json',
  JSON.stringify({ checks, pass, total: checks.length, errs, raw: out }, null, 1));
console.log(`PARSE-TEST ${pass}/${checks.length} PASS`);
for (const c of checks) if (!c.ok) console.log('  FAIL', c.name, '=>', JSON.stringify(c.detail));
if (errs.length) console.log('  PAGE-ERRORS', errs.slice(0, 3));
try { await send('Browser.close'); } catch (e) { }
process.exit(pass === checks.length ? 0 : 1);
