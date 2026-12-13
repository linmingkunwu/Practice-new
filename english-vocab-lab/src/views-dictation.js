/* ============================================================
   听写系统 + 纸笔试卷生成
   ============================================================ */
const DICT_MODES = [
  { key: 'en', name: '英语听写', desc: '播放单词发音，输入拼写', icon: 'headphones' },
  { key: 'zh', name: '中文默写英文', desc: '看中文释义，写出英语单词', icon: 'edit' },
  { key: 'reverse', name: '英译中', desc: '看英语单词，写出中文释义', icon: 'bookOpen' },
  { key: 'mixed', name: '混合听写', desc: '发音、中文、词组、例句随机切换', icon: 'shuffle' },
  { key: 'phrase', name: '词组听写', desc: '听固定搭配，写出完整词组', icon: 'link' },
  { key: 'sentence', name: '句子听写', desc: '听完整例句，写出整句', icon: 'quote' },
  { key: 'timed', name: '限时挑战', desc: '倒计时内完成一组题', icon: 'clock' }
];

const DICT_DEFAULT = {
  mode: 'en', source: 'all', category: '四级词汇', count: 10, accent: 'us',
  rate: 0.8, repeat: 1, autoNext: true, hint: false, shuffle: true, seconds: 120, includeCognitive: false,
  textbookId: '', tbPart: '', tbLessonIds: [], tbLessonFrom: '', tbLessonTo: '', tbLessonHalf: 'all', tbOrder: 'random', tbMistakeWordIds: [], tbLevel: ''
};

function dictOptions() {
  let o;
  try { o = Object.assign({}, DICT_DEFAULT, JSON.parse(sessionStorage.getItem('evlab.dict.options') || '{}')); }
  catch (e) { o = { ...DICT_DEFAULT }; }
  /* 新版默认：有教材时直接进「教材词库 + Lesson 1」，避免默认全部词库把未学课混进来。
     每个会话只迁移一次，之后仍尊重用户自己的选择。 */
  try {
    const hasBook = typeof STATE !== 'undefined' && (STATE.textbooks || []).length > 0;
    if (sessionStorage.getItem('evlab.dict.optver') !== '2') {
      if (hasBook) {
        const bk = STATE.textbooks[0];
        const ls = TB.lessons(bk);
        o.source = 'textbook';
        o.textbookId = bk.id;
        o.includeCognitive = !!SETTINGS.includeCognitive;
        if (ls.some(l => l.id === 'L1')) { o.tbLessonFrom = 'L1'; o.tbLessonTo = 'L1'; }
      } else {
        o.source = 'all';
      }
      sessionStorage.setItem('evlab.dict.optver', '2');
      sessionStorage.setItem('evlab.dict.options', JSON.stringify(o));
    }
  } catch (e) { }
  return o;
}
function saveDictOptions(o) { try { sessionStorage.setItem('evlab.dict.options', JSON.stringify(o)); } catch (e) { } }

let DICT = null;
let DICT_TIMER = null;
let VIEW_CLEANUP = null;

VIEWS.dictation = {
  title: '英语听写',
  render() {
    if (DICT && DICT.stage !== 'setup') return renderDictSession();
    return renderDictSetup();
  },
  mount() {
    if (DICT?.stage === 'result') { mountDictResult(); return; }
    if (DICT && DICT.stage !== 'setup') { mountDictSession(); return; }
    mountDictSetup();
  }
};

function renderDictSetup() {
  const o = dictOptions();
  const mode = DICT_MODES.find(m => m.key === o.mode) || DICT_MODES[0];
  const presetIds = sessionStorage.getItem('evlab.dictate.words');
  let presetCount = 0;
  try { presetCount = JSON.parse(presetIds || '[]').length; } catch (e) { }
  const sourceOptions = [
    ['all', `全部词库（${STATE.words.length}）`],
    ['favorites', `收藏单词（${STATE.words.filter(w => w.favorite).length}）`],
    ['mistakes', `错题本（${STATE.mistakes.length}）`],
    ['category', '按分类选择'],
    ['custom', presetCount ? `指定单词（${presetCount}）` : '指定单词'],
    ['textbook', `教材词库（${STATE.textbooks.length} 本）`]
  ];
  return `
  ${pageHead('英语听写', '先在纸上写，再用“手写批改”上传；也可以直接在输入框作答。判分不会把拼写错误当作正确。', `
    <button class="btn" data-nav="#/paper">${icon('printer')} 生成纸笔试卷</button>
    <button class="btn" data-nav="#/ocr">${icon('camera')} 批改手写作业</button>`)}
  <div class="dictation-wrap">
    <div class="card" style="margin-bottom:16px">
      <div class="card-h"><h3>1. 选择模式</h3><span class="small muted">${mode.desc}</span></div>
      <div class="card-b">
        <div class="mode-grid">
          ${DICT_MODES.map(m => `<button class="mode-card ${o.mode === m.key ? 'active' : ''}" data-mode="${m.key}">
            <div class="row" style="gap:7px;margin-bottom:4px"><span style="color:var(--accent)">${icon(m.icon)}</span><b>${m.name}</b></div>
            <span>${m.desc}</span>
          </button>`).join('')}
        </div>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="card-h"><h3>2. 题目与播放</h3></div>
      <div class="card-b">
        <div class="form-grid">
          <div class="field">
            <label>词库范围</label>
            <select class="select" id="dict-source">${sourceOptions.map(([v, l]) => `<option value="${v}" ${o.source === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          </div>
          <div class="field">
            <label>题目数量</label>
            <select class="select" id="dict-count">${[5, 10, 15, 20, 30, 50].map(n => `<option ${o.count === n ? 'selected' : ''}>${n}</option>`).join('')}</select>
          </div>
          <div class="field" id="category-field" style="${o.source === 'category' ? '' : 'display:none'}">
            <label>分类</label>
            <select class="select" id="dict-category">${allCategories().map(c => `<option ${o.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
          </div>
          <div class="field">
            <label>发音口音</label>
            <select class="select" id="dict-accent">
              <option value="us" ${o.accent === 'us' ? 'selected' : ''}>美式发音 (en-US)</option>
              <option value="uk" ${o.accent === 'uk' ? 'selected' : ''}>英式发音 (en-GB)</option>
            </select>
          </div>
          <div class="field">
            <label>语速</label>
            <select class="select" id="dict-rate">${Array.from(new Set([0.6, 0.8, 1.0, 1.2, +o.rate])).sort((a,b)=>a-b).map(r => `<option value="${r}" ${+o.rate === r ? 'selected' : ''}>${r.toFixed(1)}×</option>`).join('')}</select>
          </div>
          <div class="field">
            <label>每题播放次数</label>
            <select class="select" id="dict-repeat">${[1, 2, 3].map(n => `<option value="${n}" ${+o.repeat === n ? 'selected' : ''}>${n} 次</option>`).join('')}</select>
          </div>
          <div class="field" id="seconds-field" style="${o.mode === 'timed' ? '' : 'display:none'}">
            <label>限时总时长</label>
            <select class="select" id="dict-seconds">${[60, 120, 180, 300, 600].map(n => `<option value="${n}" ${+o.seconds === n ? 'selected' : ''}>${n / 60} 分钟</option>`).join('')}</select>
          </div>
        </div>
        <div id="dict-textbook-fields" style="${o.source === 'textbook' ? '' : 'display:none'}">
          <div class="hr"></div>
          ${STATE.textbooks.length ? (() => {
            const tb = TB.getBook(o.textbookId) || STATE.textbooks[0];
            const lessons = tb ? TB.lessons(tb) : [];
            return `<div class="form-grid">
              <div class="field"><label>教材</label><select class="select" id="dict-textbook">${STATE.textbooks.map(b => `<option value="${b.id}" ${tb && tb.id === b.id ? 'selected' : ''}>${esc(b.title)}${b.edition ? ' · ' + esc(b.edition) : ''}</option>`).join('')}</select></div>
              <div class="field"><label>Part 范围</label><select class="select" id="dict-tb-part"><option value="">全部 Part</option>${tb ? TB.parts(tb).map(p => `<option value="${p.id}" ${o.tbPart === p.id ? 'selected' : ''}>${esc(p.title)}</option>`).join('') : ''}</select></div>
              <div class="field"><label>起始 Lesson</label><select class="select" id="dict-tb-from"><option value="">第一个 Lesson</option>${lessons.map(l => `<option value="${l.id}" ${o.tbLessonFrom === l.id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select></div>
              <div class="field"><label>结束 Lesson</label><select class="select" id="dict-tb-to"><option value="">最后一个 Lesson</option>${lessons.map(l => `<option value="${l.id}" ${o.tbLessonTo === l.id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select></div>
              <div class="field"><label>每课分段</label><select class="select" id="dict-tb-half">
                <option value="all" ${o.tbLessonHalf !== 'first' && o.tbLessonHalf !== 'second' ? 'selected' : ''}>整课</option>
                <option value="first" ${o.tbLessonHalf === 'first' ? 'selected' : ''}>前半</option>
                <option value="second" ${o.tbLessonHalf === 'second' ? 'selected' : ''}>后半</option>
              </select></div>
              <div class="field"><label>顺序</label><select class="select" id="dict-tb-order"><option value="original" ${o.tbOrder === 'original' ? 'selected' : ''}>原书顺序</option><option value="random" ${o.tbOrder !== 'original' ? 'selected' : ''}>随机抽取</option></select></div>
              <div class="field"><label>词汇等级</label><select class="select" id="dict-tb-level"><option value="">全部等级</option>${tb ? TB.levels(tb).map(lv => `<option value="${esc(lv)}" ${o.tbLevel === lv ? 'selected' : ''}>${esc(lv)}</option>`).join('') : ''}</select></div>
              <div class="field"><label>认知词表</label><label class="check"><input type="checkbox" id="dict-tb-cognitive" ${o.includeCognitive ? 'checked' : ''}><span>包含 Part IV 认知词汇</span></label></div>
            </div>
            <div class="hint" style="margin-top:7px">${esc(tb.title)} · 已确认词条 ${(tb.stats?.confirmed || 0)} 个。一课词量多时，把“每课分段”设为前半或后半，各练一半。随机模式不会改写原书顺序。</div>`;
          })() : `<div class="explain">还没有教材。请先到 <a href="#/textbooks">教材中心</a> 导入并校对词条。</div>`}
        </div>
        <div class="row wrap" style="margin-top:14px;gap:18px">
          <label class="check"><input type="checkbox" id="dict-auto" ${o.autoNext ? 'checked' : ''}><span>答对后自动进入下一题</span></label>
          <label class="check"><input type="checkbox" id="dict-hint" ${o.hint ? 'checked' : ''}><span>显示首字母提示</span></label>
          <label class="check"><input type="checkbox" id="dict-shuffle" ${o.shuffle ? 'checked' : ''}><span>随机顺序</span></label>
        </div>
        <div class="hr"></div>
        <div class="row wrap" style="gap:8px">
          <button class="btn primary lg" id="dict-start" style="flex:1;min-width:180px">${icon('play')} 开始听写</button>
          <button class="btn" id="dict-test-voice">${icon('volume')} 测试发音</button>
          <button class="btn ghost" data-nav="#/review">${icon('refresh')} 先复习到期词</button>
        </div>
        <div class="hint" style="margin-top:8px">${esc(PRONUNCIATION_NOTE)} 如果点击后没有声音，先点“测试发音”并检查系统音量。</div>
      </div>
    </div>

    <div class="card">
      <div class="card-h"><h3>键盘操作</h3></div>
      <div class="card-b row wrap" style="gap:16px">
        <span class="small"><span class="kbd">Enter</span> 提交</span>
        <span class="small"><span class="kbd">Space</span> 播放（输入框聚焦时不触发）</span>
        <span class="small"><span class="kbd">←</span><span class="kbd">→</span> 切换题目</span>
        <span class="small"><span class="kbd">Esc</span> 关闭弹窗</span>
      </div>
    </div>
  </div>`;
}

function mountDictSetup() {
  const o = dictOptions();
  const upd = (patch) => { Object.assign(o, patch); saveDictOptions(o); };
  $$('[data-mode]').forEach(b => b.addEventListener('click', () => {
    upd({ mode: b.dataset.mode });
    $$('[data-mode]').forEach(x => x.classList.toggle('active', x === b));
    const sf = $('#seconds-field'); if (sf) sf.style.display = b.dataset.mode === 'timed' ? '' : 'none';
  }));
  const src = $('#dict-source');
  if (src) src.addEventListener('change', () => {
    upd({ source: src.value });
    const cf = $('#category-field'); if (cf) cf.style.display = src.value === 'category' ? '' : 'none';
    const tf = $('#dict-textbook-fields'); if (tf) tf.style.display = src.value === 'textbook' ? '' : 'none';
    if (src.value === 'textbook') renderRoute();
  });
  $('#dict-textbook')?.addEventListener('change', e => { upd({ textbookId: e.target.value, tbPart: '', tbLessonIds: [], tbLessonFrom: '', tbLessonTo: '', tbLevel: '' }); renderRoute(); });
  $('#dict-tb-part')?.addEventListener('change', e => upd({ tbPart: e.target.value, tbLessonIds: [] }));
  $('#dict-tb-from')?.addEventListener('change', e => upd({ tbLessonFrom: e.target.value, tbLessonIds: [] }));
  $('#dict-tb-to')?.addEventListener('change', e => upd({ tbLessonTo: e.target.value, tbLessonIds: [] }));
  $('#dict-tb-half')?.addEventListener('change', e => upd({ tbLessonHalf: e.target.value }));
  $('#dict-tb-order')?.addEventListener('change', e => upd({ tbOrder: e.target.value }));
  $('#dict-tb-level')?.addEventListener('change', e => upd({ tbLevel: e.target.value }));
  $('#dict-tb-cognitive')?.addEventListener('change', e => upd({ includeCognitive: e.target.checked }));
  [['#dict-count', 'count', Number], ['#dict-accent', 'accent', String], ['#dict-rate', 'rate', Number], ['#dict-repeat', 'repeat', Number], ['#dict-category', 'category', String], ['#dict-seconds', 'seconds', Number]].forEach(([sel, key, cast]) => {
    const el = $(sel); if (el) el.addEventListener('change', () => upd({ [key]: cast(el.value) }));
  });
  [['#dict-auto', 'autoNext'], ['#dict-hint', 'hint'], ['#dict-shuffle', 'shuffle']].forEach(([sel, key]) => {
    const el = $(sel); if (el) el.addEventListener('change', () => upd({ [key]: el.checked }));
  });
  $('#dict-test-voice')?.addEventListener('click', () => Speech.playWord('vocabulary', { lang: o.accent, times: 1 }));
  $('#dict-start')?.addEventListener('click', () => startDictation(dictOptions()));
}

async function buildDictItems(o) {
  let words = STATE.words.slice();
  let tbBook = null; const tbMeta = new Map();
  if (o.source === 'favorites') words = words.filter(w => w.favorite);
  if (o.source === 'category') words = words.filter(w => (w.category || []).includes(o.category));
  if (o.source === 'mistakes') {
    const ids = STATE.mistakes.filter(m => m.type === 'word').map(m => m.refId);
    words = STATE.words.filter(w => ids.includes(w.id));
  }
  if (o.source === 'custom') {
    let ids = [];
    try { ids = JSON.parse(sessionStorage.getItem('evlab.dictate.words') || '[]'); } catch (e) { }
    words = STATE.words.filter(w => ids.includes(w.id));
  }
  if (o.source === 'textbook') {
    tbBook = TB.getBook(o.textbookId) || STATE.textbooks[0];
    if (!tbBook) { toast('还没有教材，请先到教材中心导入', 'warn'); return []; }
    let lessonIds = Array.isArray(o.tbLessonIds) ? o.tbLessonIds.filter(Boolean) : [];
    if (!lessonIds.length && (o.tbLessonFrom || o.tbLessonTo)) {
      const all = TB.lessons(tbBook);
      let a = all.findIndex(l => l.id === o.tbLessonFrom);
      let b = all.findIndex(l => l.id === o.tbLessonTo);
      if (a < 0) a = 0; if (b < 0) b = all.length - 1;
      if (a > b) [a, b] = [b, a];
      lessonIds = all.slice(a, b + 1).map(l => l.id);
    }
    const lessonHalf = o.tbLessonHalf === 'first' || o.tbLessonHalf === 'second' ? o.tbLessonHalf : '';
    let entries = await TB.studyEntries(tbBook.id, { partId: o.tbPart, lessonIds, level: o.tbLevel, includeCognitive: !!o.includeCognitive, lessonHalf, mode: o.tbOrder === 'random' ? 'random' : 'original' });
    if (Array.isArray(o.tbMistakeWordIds) && o.tbMistakeWordIds.length) {
      const allow = new Set(o.tbMistakeWordIds);
      entries = entries.filter(e => allow.has(e.masterWordId));
    }
    if (!entries.length) {
      let why = '这个教材范围没有已确认词条，请先完成校对';
      /* 先看“整段、不筛错词、不勾认知”时是否本来就没词，再判断是分段还是错词导致为空。
         顺序错了会把 L1 的错词问题误报成认知词问题。 */
      const base = await TB.studyEntries(tbBook.id, { partId: o.tbPart, lessonIds, level: o.tbLevel, mode: 'original' });
      if (!base.length && !o.includeCognitive) {
        const withCog = await TB.studyEntries(tbBook.id, { partId: o.tbPart, lessonIds, level: o.tbLevel, includeCognitive: true, mode: 'original' });
        if (withCog.length) why = '所选范围属于 Part IV 认知词汇，请勾选“包含 Part IV 认知词汇”';
      }
      if (why.startsWith('这个教材范围') && Array.isArray(o.tbMistakeWordIds) && o.tbMistakeWordIds.length) {
        why = '这些错词不在当前分段或筛选范围内：请把“每课分段”改为整课、词汇等级改为全部等级后再试';
      }
      if (why.startsWith('这个教材范围') && lessonHalf) {
        why = '这一段没有可用词条：换“前半/后半”，或把“每课分段”改为整课';
      }
      toast(why, 'warn', 6000); return [];
    }
    entries.forEach(e => tbMeta.set(e.masterWordId, e));
    words = entries.map(e => wordById(e.masterWordId)).filter(Boolean);
    if (!words.length) { toast('教材词条尚未合并到全局词库，请在校对页确认', 'warn', 4000); return []; }
  }
  if (!words.length) {
    if (o.source !== 'all') { toast('所选范围没有可用词条，请更换范围或先添加单词。', 'warn', 4000); return []; }
    words = STATE.words.slice();
  }
  /* 认知层开关对“全部 / 分类 / 收藏 / 错词”等范围生效；
     “指定单词”（custom）是用户显式挑选，不在这里拦截。教材范围由 studyEntries 处理。 */
  if (o.source !== 'textbook' && o.source !== 'custom' && !SETTINGS.includeCognitive) {
    words = words.filter(w => !isCognitiveWord(w));
  }
  if (o.source !== 'textbook' && o.shuffle) words = shuffle(words);
  if (o.source === 'textbook' && o.tbOrder === 'random') words = shuffle(words);
  words = words.slice(0, o.count);
  const items = [];
  if (o.mode === 'phrase') {
    let pool = STATE.phrases.slice();
    if (o.source !== 'all') {
      const allow = new Set(words.map(w => w.word));
      const filtered = pool.filter(p => allow.has(p.word));
      if (!filtered.length) { toast('所选范围没有词组，请换一个范围或改用单词模式。', 'warn', 4000); return []; }
      pool = filtered;
    }
    if (o.shuffle) pool = shuffle(pool);
    pool.slice(0, o.count).forEach(p => items.push({
      type: 'word', refId: p.id, kind: 'phrase', promptType: 'listen', prompt: p.phrase,
      answer: p.phrase, sub: p.zh, hintText: p.phrase.slice(0, 1) + '…', speak: p.phrase, phraseId: p.id
    }));
    return tbDecorateDictItems(items, tbBook, tbMeta);
  }
  if (o.mode === 'sentence') {
    const exs = shuffle(words.flatMap(w => (w.examples || []).map(ex => ({ w, ex })))).slice(0, o.count);
    exs.forEach(x => items.push({
      type: 'sentence', refId: x.w.id, kind: 'sentence', promptType: 'listen', prompt: x.ex.en,
      answer: x.ex.en, sub: x.ex.zh, hintText: x.ex.en.slice(0, 1) + '…', speak: x.ex.en, wordId: x.w.id
    }));
    return tbDecorateDictItems(items, tbBook, tbMeta);
  }
  words.forEach(w => {
    let kind = o.mode;
    if (o.mode === 'mixed') kind = ['en', 'zh', 'reverse', 'example', 'phrase'][Math.floor(Math.random() * 5)];
    if (o.mode === 'timed') kind = ['en', 'zh', 'reverse'][Math.floor(Math.random() * 3)];
    if (kind === 'phrase') {
      const ph = STATE.phrases.find(p => p.word === w.word);
      if (ph) {
        items.push({ type: 'word', refId: ph.id, kind: 'phrase', promptType: 'listen', prompt: ph.phrase, answer: ph.phrase, sub: ph.zh, speak: ph.phrase, hintText: ph.phrase.slice(0, 1) + '…', phraseId: ph.id });
        return;
      }
      kind = 'en';
    }
    if (kind === 'example') {
      const ex = (w.examples || [])[0];
      if (ex) {
        items.push({ type: 'word', refId: w.id, kind: 'word', promptType: 'example', prompt: ex.en, answer: w.word, sub: '听例句，写出目标词', speak: ex.en, wordId: w.id, example: ex });
        return;
      }
      kind = 'en';
    }
    if (kind === 'zh') items.push({ type: 'word', refId: w.id, kind: 'word', promptType: 'zh', prompt: w.meaning, answer: w.word, sub: `${w.pos || ''} · 中文释义`, speak: w.word, wordId: w.id, hintText: w.word.slice(0, 1) + '…' });
    else if (kind === 'reverse') items.push({ type: 'zh', refId: w.id, kind: 'word', promptType: 'en', prompt: w.word, answer: w.meaning, sub: w.pos || '', speak: w.word, wordId: w.id, hintText: w.meaning.slice(0, 1) + '…' });
    else items.push({ type: 'word', refId: w.id, kind: 'word', promptType: 'listen', prompt: w.word, answer: w.word, sub: w.meaning, speak: w.word, wordId: w.id, hintText: w.word.slice(0, 1) + '…' });
  });
  return tbDecorateDictItems(items, tbBook, tbMeta);
}

function tbDecorateDictItems(items, book, meta) {
  if (!book || !meta || !meta.size) return items;
  items.forEach(it => {
    let e = meta.get(it.refId) || (it.wordId ? meta.get(it.wordId) : null);
    if (!e) {
      const target = it.answer || it.prompt;
      e = [...meta.values()].find(x => TB.normalize(x.word) === TB.normalize(target) || (it.kind === 'phrase' && TB.normalize(x.word) === TB.normalize((it.prompt || '').split(' ')[0])));
    }
    if (e) {
      Object.assign(it, {
        bookId: book.id, bookTitle: book.title, lessonId: e.lessonId || '', lessonTitle: e.lessonTitle || '',
        entryId: e.id, sourceLabel: `${book.title}${e.lessonTitle ? ' · ' + e.lessonTitle : ''}`,
        /* 听写与原书核对优先使用原书标音；退回 IPA 时明确标注来源，不含推测发音 */
        pronunciation: tbPreferredPhonetic(e).value,
        pronunciationSource: tbPreferredPhonetic(e).source,
        pronunciationLabel: tbPreferredPhonetic(e).label,
        phoneticOriginalBook: e.phoneticOriginalBook || '',
        phoneticIPA: e.phoneticIPA || ''
      });
    }
  });
  return items;
}

async function startDictation(o) {
  let preset = [];
  try { preset = JSON.parse(sessionStorage.getItem('evlab.dictate.words') || '[]'); } catch (e) { }
  let forced = false;
  try { forced = sessionStorage.getItem('evlab.dictate.force') === '1'; } catch (e) { }
  if (preset.length && forced) o.source = 'custom';
  else if (preset.length) {
    // 上一次“听写此词”的意图已过期，不能劫持本次范围选择
    try { sessionStorage.removeItem('evlab.dictate.words'); } catch (e) { }
    preset = [];
  }
  const items = await buildDictItems(o);
  if (!items.length) { toast('当前范围没有可用题目，请换一个词库范围或先添加单词。', 'warn'); return; }
  DICT = {
    stage: 'run', mode: o.mode, opts: o, items, idx: 0, score: 0, results: [], checked: false,
    given: '', startedAt: Date.now(), timeLeft: o.mode === 'timed' ? o.seconds : null, revealed: false
  };
  sessionStorage.removeItem('evlab.dictate.words');
  sessionStorage.removeItem('evlab.dictate.force');
  if (VIEW_CLEANUP) { VIEW_CLEANUP(); VIEW_CLEANUP = null; }
  renderRoute();
}

function currentItem() { return DICT && DICT.items[DICT.idx]; }

function renderDictSession() {
  if (DICT.stage === 'result') return renderDictResult();
  const it = currentItem();
  if (!it) { DICT.stage = 'result'; return renderDictResult(); }
  // 返回已作答的题目时恢复当时的结果，避免同一题重复计分
  const answered = DICT.results.find(r => r.idx === DICT.idx);
  if (answered && !DICT.checked) {
    DICT.checked = true; DICT.given = answered.given || '';
    DICT.lastResult = answered; DICT.revealed = answered.status === 'skipped';
  }
  const o = DICT.opts;
  const isZhAnswer = it.type === 'zh';
  const isSentence = it.type === 'sentence';
  const promptHtml = {
    listen: `<div class="prompt-box"><div class="prompt-sub">${esc(it.sub || '听发音，写出答案')}</div>
      <button class="btn primary lg" id="dict-play" style="margin:6px 0">${icon('volume')} 播放${DICT.mode === 'phrase' ? '词组' : DICT.mode === 'sentence' ? '句子' : '发音'}</button>
      <div class="row" style="gap:6px;justify-content:center"><span class="tiny muted">${it.kind === 'sentence' ? '整句较长，可反复听' : '没听清可以再点一次'}</span></div>
      ${it.pronunciation ? `<div class="row" style="gap:6px;justify-content:center;margin-top:6px"><span class="tiny muted mono">${esc(it.pronunciation)}</span><span class="tiny muted">${esc(it.pronunciationLabel || '')}</span></div>` : ''}</div>`,
    zh: `<div class="prompt-box"><div class="prompt-sub">根据中文释义写出英语单词</div><div class="prompt-zh">${esc(it.prompt)}</div><div class="prompt-sub">${esc(it.sub || '')}</div></div>`,
    en: `<div class="prompt-box"><div class="prompt-sub">写出这个单词的中文释义</div><div class="prompt-en">${esc(it.prompt)}</div><div class="row" style="gap:8px">${speakBtn(it.prompt, { times: 1 })}<span class="tiny muted">${esc(it.sub || '')}</span></div></div>`,
    example: `<div class="prompt-box"><div class="prompt-sub">听例句，写出横线处的目标词</div><div class="en" style="font-size:19px;line-height:1.7;max-width:600px">${esc((it.example?.en || '').replace(new RegExp(it.answer, 'i'), '_____'))}</div><button class="btn primary" id="dict-play" style="margin-top:8px">${icon('volume')} 播放例句</button></div>`
  }[it.promptType] || '';
  return `
  ${pageHead(`${DICT.mode === 'timed' ? '限时挑战' : '听写进行中'}`, `第 ${DICT.idx + 1} / ${DICT.items.length} 题 · 已答对 ${DICT.score} 题`, `<button class="btn ghost" id="dict-exit">${icon('x')} 结束</button>`)}
  <div class="dictation-wrap">
    <div class="row" style="margin-bottom:8px"><div class="progress" style="flex:1"><i style="width:${(DICT.idx / DICT.items.length) * 100}%"></i></div>
      ${DICT.mode === 'timed' ? `<span class="badge ${DICT.timeLeft <= 30 ? 'bad' : 'warn'}" id="dict-timer">${icon('clock')} ${formatClock(DICT.timeLeft)}</span>` : `<span class="small muted">${DICT.idx + 1} / ${DICT.items.length}</span>`}
    </div>
    <div class="card pad">
      <div class="qmeta">
        <span class="badge info">${it.type === 'sentence' ? '句子' : it.type === 'zh' ? '释义' : it.kind === 'phrase' ? '词组' : '单词'}</span>
        ${it.sourceLabel ? `<span class="badge purple" title="${esc(it.sourceLabel)}">${esc(it.lessonTitle || it.bookTitle)}</span>` : ''}
        <span>${o.accent === 'uk' ? '英式' : '美式'} ${o.rate}× · 播放 ${o.repeat} 次</span>
        <span class="spacer"></span>
        <button class="btn sm ghost" id="dict-change-accent">${icon('flip')} 换口音</button>
      </div>
      ${promptHtml}
      <div class="answer-line" style="margin-top:16px">
        <input class="answer-input" id="dict-input" autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="${isZhAnswer ? '输入中文释义…' : isSentence ? '输入完整句子…' : '输入英文…'}"
          value="${esc(DICT.given)}" ${DICT.checked ? 'disabled' : ''}>
        <button class="btn primary" id="dict-check" style="height:52px;min-width:88px" ${DICT.checked ? 'disabled' : ''}>${icon('check')} 检查</button>
      </div>
      <div class="row wrap" style="margin-top:10px;gap:8px">
        <button class="btn sm" id="dict-play-small">${icon('volume')} 播放</button>
        <button class="btn sm ghost" id="dict-hint">${icon('sparkles')} 首字母提示</button>
        <button class="btn sm ghost" id="dict-reveal">查看答案</button>
        <span class="spacer"></span>
        ${DICT.mode !== 'timed' ? `<button class="btn sm ghost" id="dict-prev" ${DICT.idx === 0 ? 'disabled' : ''}>${icon('chevronLeft')} 上一题</button><button class="btn sm ghost" id="dict-next" ${DICT.idx === DICT.items.length - 1 ? 'disabled' : ''}>下一题 ${icon('chevronRight')}</button>` : ''}
      </div>
      <div id="dict-feedback" style="margin-top:14px">${DICT.checked ? renderDictFeedback() : ''}</div>
    </div>
  </div>`;
}

function formatClock(s) { s = Math.max(0, s || 0); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }

function renderDictFeedback() {
  const it = currentItem(); const r = DICT.lastResult;
  if (!r) return '';
  const cls = r.status === 'correct' || r.status === 'variant' ? 'ok' : r.status === 'partial' ? 'warn' : 'bad';
  const label = r.status === 'correct' ? '正确' : r.status === 'variant' ? '可接受的表达' : r.status === 'partial' ? '部分正确' : r.status === 'skipped' ? '已查看答案' : '错误';
  return `<div class="feedback ${cls}" id="dict-fb">
    <div class="row wrap"><b style="flex:1">${label}</b>
      <span class="badge ${cls === 'ok' ? 'ok' : cls === 'warn' ? 'warn' : 'bad'}">${r.status === 'correct' || r.status === 'variant' ? '记为正确' : '已加入复习队列'}</span></div>
    <div style="margin-top:8px" class="row wrap"><span class="small muted" style="width:64px">标准答案</span><b class="en" style="font-size:16px">${esc(it.answer)}</b>
      ${it.type !== 'sentence' ? speakBtn(it.answer, { times: 1 }) : ''}</div>
    ${it.type === 'zh' ? `<div class="small muted" style="margin-top:4px">你的答案：${esc(DICT.given || '（空）')}</div>` : (!(r.status === 'correct' || r.status === 'variant') ? `<div class="diff" style="margin-top:6px">${GRADING.diffHtml(it.answer, DICT.given)}</div>` : '')}
    ${r.notes?.length ? `<div class="small" style="margin-top:5px">${r.notes.map(esc).join('；')}</div>` : ''}
    ${r.errors?.length ? `<div class="small" style="margin-top:5px;color:var(--text-2)">${r.errors.map(e => `<b>${esc(e.type)}</b>：${esc(e.detail)}`).join(' · ')}</div>` : ''}
    <div class="row" style="margin-top:11px"><button class="btn sm" id="dict-play-answer">${icon('volume')} 听标准读音</button><span class="spacer"></span><button class="btn sm primary" id="dict-continue">${DICT.idx >= DICT.items.length - 1 ? '查看结果' : '下一题'} ${icon('arrowRight')}</button></div>
  </div>`;
}

function mountDictSession() {
  if (!DICT || DICT.stage !== 'run') return;
  const it = currentItem(); const o = DICT.opts;
  const input = $('#dict-input');
  if (input && !DICT.checked) { input.focus(); input.addEventListener('input', () => { DICT.given = input.value; }); }
  const play = () => {
    if (!it) return;
    const target = it.promptType === 'example' ? (it.example?.en || it.answer) : (it.speak || it.answer);
    Speech.playWord(target, { lang: o.accent, rate: o.rate, times: o.repeat });
    const b = $('#dict-play'); if (b) { b.classList.add('playing'); setTimeout(() => b.classList.remove('playing'), 900); }
  };
  $('#dict-play')?.addEventListener('click', play);
  $('#dict-play-small')?.addEventListener('click', play);
  $('#dict-change-accent')?.addEventListener('click', () => {
    DICT.opts.accent = DICT.opts.accent === 'us' ? 'uk' : 'us'; saveDictOptions(DICT.opts); toast('已切换为' + (DICT.opts.accent === 'uk' ? '英式' : '美式') + '发音', 'info'); renderRoute();
  });
  $('#dict-check')?.addEventListener('click', checkDictation);
  $('#dict-play-answer')?.addEventListener('click', () => Speech.playWord(it.answer, { lang: o.accent, times: 1 }));
  $('#dict-continue')?.addEventListener('click', () => { DICT.idx++; DICT.checked = false; DICT.given = ''; DICT.revealed = false; DICT.lastResult = null; renderRoute(); });
  $('#dict-prev')?.addEventListener('click', () => { if (DICT.idx > 0) { DICT.idx--; DICT.checked = false; DICT.given = ''; DICT.lastResult = null; renderRoute(); } });
  $('#dict-next')?.addEventListener('click', () => { if (DICT.idx < DICT.items.length - 1) { DICT.idx++; DICT.checked = false; DICT.given = ''; DICT.lastResult = null; renderRoute(); } });
  $('#dict-exit')?.addEventListener('click', async () => {
    if (await confirmDialog('结束本组听写？已作答的题目会保留在统计与错题中。', { okText: '结束' })) finishDictation(true);
  });
  $('#dict-hint')?.addEventListener('click', () => {
    const hint = it.type === 'sentence' ? it.answer.split(/\s+/).map((w, i) => i === 0 ? w : w.replace(/[a-z]/gi, '·')).join(' ') : (it.hintText || it.answer.slice(0, 1) + '…');
    toast(`提示：${hint}`, 'info', 4200);
  });
  $('#dict-reveal')?.addEventListener('click', async () => {
    if (DICT.checked) return;
    if (!await confirmDialog(`查看答案会把本题记为未掌握，答案：${it.answer}`, { okText: '查看答案', danger: true })) return;
    DICT.checked = true; DICT.revealed = true; DICT.given = input ? input.value : '';
    DICT.lastResult = { status: 'skipped', expected: it.answer, given: DICT.given, notes: ['查看了答案，本题记为未掌握'], errors: [] };
    recordDictResult(DICT.lastResult, it);
    if (input) input.classList.add('bad');
    await SRS.recordResult({ type: it.kind === 'sentence' ? 'sentence' : it.kind === 'phrase' ? 'phrase' : 'word', refId: it.refId, prompt: it.prompt, answer: it.answer }, false, { given: DICT.given, source: 'dictation', bookId: it.bookId, bookTitle: it.bookTitle, lessonId: it.lessonId, lessonTitle: it.lessonTitle, entryId: it.entryId });
    $('#dict-feedback').innerHTML = renderDictFeedback();
    $('#dict-check')?.setAttribute('disabled', '');
    renderDictFeedbackBindings();
  });
  if (DICT.mode === 'timed' && !DICT.checked) {
    if (DICT_TIMER) clearInterval(DICT_TIMER);
    DICT_TIMER = setInterval(() => {
      if (!DICT || DICT.stage !== 'run') { clearInterval(DICT_TIMER); return; }
      DICT.timeLeft--;
      const el = $('#dict-timer'); if (el) el.innerHTML = `${icon('clock')} ${formatClock(DICT.timeLeft)}`;
      if (DICT.timeLeft <= 0) { clearInterval(DICT_TIMER); toast('时间到，自动交卷', 'warn'); finishDictation(true); }
    }, 1000);
  }
  if (input && !DICT.checked) {
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); checkDictation(); }
    });
  }
  if (!DICT.checked) setTimeout(play, 320);
  VIEW_CLEANUP = () => { if (DICT_TIMER) { clearInterval(DICT_TIMER); DICT_TIMER = null; } };
}

function renderDictFeedbackBindings() {
  const it = currentItem(); const o = DICT.opts;
  $('#dict-play-answer')?.addEventListener('click', () => Speech.playWord(it.answer, { lang: o.accent, times: 1 }));
  $('#dict-continue')?.addEventListener('click', () => {
    if (DICT.stage === 'result') { renderRoute(); return; }
    DICT.idx++; DICT.checked = false; DICT.given = ''; DICT.revealed = false; DICT.lastResult = null; renderRoute();
  });
}

function recordDictResult(r, it) {
  const idx = DICT.idx;
  const entry = { ...r, item: it, idx };
  const prev = DICT.results.find(x => x.idx === idx);
  if (prev) Object.assign(prev, entry); else DICT.results.push(entry);
  DICT.score = DICT.results.filter(x => x.status === 'correct' || x.status === 'variant').length;
}

async function checkDictation() {
  if (!DICT || DICT.checked) return;
  const it = currentItem();
  const input = $('#dict-input');
  const given = (input ? input.value : DICT.given || '').trim();
  if (!given) { toast(it.type === 'zh' ? '请先写下中文释义' : '请先输入答案', 'warn'); if (input) input.focus(); return; }
  DICT.given = given;
  const r = GRADING.grade({ type: it.type, answer: it.answer, variants: it.variants }, given);
  DICT.checked = true; DICT.lastResult = r;
  const ok = r.status === 'correct' || r.status === 'variant';
  recordDictResult(r, it);
  if (input) { input.classList.add(ok ? 'ok' : 'bad'); input.disabled = true; }
  await SRS.recordResult({
    type: it.kind === 'sentence' ? 'sentence' : it.kind === 'phrase' ? 'phrase' : 'word',
    refId: it.refId, prompt: it.prompt, answer: it.answer
  }, ok, { given, source: 'dictation', bookId: it.bookId, bookTitle: it.bookTitle, lessonId: it.lessonId, lessonTitle: it.lessonTitle, entryId: it.entryId });
  $('#dict-feedback').innerHTML = renderDictFeedback();
  renderDictFeedbackBindings();
  const cb = $('#dict-check'); if (cb) cb.disabled = true;
  if (ok && DICT.opts.autoNext && DICT.idx < DICT.items.length - 1) {
    setTimeout(() => { if (!DICT || DICT.stage !== 'run' || !DICT.checked) return; DICT.idx++; DICT.checked = false; DICT.given = ''; DICT.lastResult = null; renderRoute(); }, 1200);
  }
}

async function finishDictation(partial = false) {
  if (!DICT) return;
  if (DICT_TIMER) { clearInterval(DICT_TIMER); DICT_TIMER = null; }
  const answered = DICT.results.length;
  const correct = DICT.results.filter(x => x.status === 'correct' || x.status === 'variant').length;
  DICT.score = correct;
  if (answered) await logSession({ kind: 'dictation', count: answered, correct, duration: Math.round((Date.now() - DICT.startedAt) / 1000), ref: DICT.mode });
  DICT.stage = 'result';
  DICT.partial = partial;
  renderRoute();
}

function mountDictResult() {
  const btn = $('#dr-repeat-wrong');
  if (!btn || !DICT) return;
  const wrong = DICT.results.filter(r => (r.status === 'wrong' || r.status === 'partial') && r.item?.bookId && r.item?.lessonId);
  if (!wrong.length) return;
  const lessonId = wrong[0].item.lessonId;
  const group = wrong.filter(x => x.item.lessonId === lessonId);
  const ids = [...new Set(group.map(x => x.item.refId))];
  btn.addEventListener('click', () => {
    const opts = Object.assign({}, dictOptions(), {
      source: 'textbook', textbookId: wrong[0].item.bookId, tbPart: '', tbLessonIds: [lessonId],
      /* 错词是按 id 精确重练：必须解除分段、等级、认知层限制，
         否则“前半”会把这些词切掉，结果一条都取不到。 */
      tbLessonFrom: '', tbLessonTo: '', tbLessonHalf: 'all', tbLevel: '', includeCognitive: true,
      tbMistakeWordIds: ids, tbOrder: 'original', mode: 'en', count: ids.length, shuffle: false
    });
    DICT = null;
    startDictation(opts);
  });
}

function renderDictResult() {
  const d = DICT; const total = d.items.length; const answered = d.results.length;
  const wrong = d.results.filter(r => r.status === 'wrong' || r.status === 'partial');
  const skipped = d.results.filter(r => r.status === 'skipped');
  const rate = answered ? d.score / answered : 0;
  return `
  ${pageHead('听写结果', `${d.mode === 'timed' ? '限时挑战' : '本组听写'} · 完成 ${answered} / ${total} 题`, `${wrong.some(x => x.item?.bookId && x.item?.lessonId) ? `<button class="btn soft" id="dr-repeat-wrong">${icon('headphones')} 重听本课错词</button>` : ''}<button class="btn" id="dr-again" data-nav="#/dictation">${icon('refresh')} 再来一组</button><button class="btn primary" data-nav="#/review">去复习错题</button>`)}
  <div style="max-width:860px;margin:0 auto">
    <div class="card pad" style="margin-bottom:16px">
      <div class="row wrap" style="gap:26px">
        <div class="ring" style="--v:${Math.round(rate * 100)};width:110px;height:110px;flex-basis:110px"><span style="font-size:24px">${Math.round(rate * 100)}%</span></div>
        <div style="flex:1;min-width:200px">
          <h2>${rate >= .9 ? '非常稳，继续保持。' : rate >= .7 ? '基本掌握，错题值得再看一遍。' : '这组偏难，先复习错词再重做。'}</h2>
          <p class="small muted">答对 ${d.score} 题，答错 ${wrong.length} 题${skipped.length ? `，查看答案 ${skipped.length} 题` : ''}。答错与查看答案的题都已进入间隔复习队列。</p>
          <div class="row wrap" style="gap:8px"><span class="badge ok">正确 ${d.score}</span><span class="badge bad">错误 ${wrong.length}</span><span class="badge">未作答 ${total - answered}</span>${d.partial ? '<span class="badge warn">提前结束</span>' : ''}</div>
        </div>
      </div>
    </div>
    ${wrong.length ? `<div class="card">
      <div class="card-h"><h3>错题回顾</h3><span class="small muted">共 ${wrong.length} 题</span></div>
      <div class="card-b stack" style="gap:0">
        ${wrong.map(r => `<div class="result-row bad" style="align-items:flex-start">
          <div class="result-mark">×</div>
          <div style="flex:1;min-width:0">
            <div class="row wrap" style="gap:8px"><b class="en">${esc(r.expected)}</b><span class="badge ${r.status === 'skipped' ? 'muted' : 'bad'}">${r.status === 'skipped' ? '查看答案' : r.status === 'partial' ? '部分正确' : '错误'}</span></div>
            <div class="small muted" style="margin-top:3px">你的答案：<span class="en">${esc(r.given || '（空）')}</span></div>
            <div class="diff" style="margin-top:4px">${GRADING.diffHtml(r.expected, r.given)}</div>
            <div class="tiny muted" style="margin-top:3px">${esc(r.notes?.join('；') || '')}</div>
          </div>
        </div>`).join('')}
      </div>
    </div>` : `<div class="card pad center"><div style="font-size:30px">✓</div><h3>全部正确</h3><p class="small muted">可以增加题量，或换“混合听写”检验迁移。</p></div>`}
    <div class="row" style="justify-content:center;margin-top:16px;gap:8px">
      <button class="btn" data-nav="#/dictation">回到听写设置</button>
      <button class="btn" data-nav="#/paper">生成纸笔试卷</button>
      <button class="btn primary" data-nav="#/ocr">上传手写作业</button>
    </div>
  </div>`;
}

/* ============================================================
   纸笔试卷生成
   ============================================================ */
let PAPER_OPTS = { title: '英语听写练习', count: 20, source: 'all', category: '四级词汇', type: 'zh', perPage: 10, showNumber: true, blanks: true, includeAnswerSheet: true, textbookId: '', tbPart: '', tbLessonIds: [], tbLessonFrom: '', tbLessonTo: '', tbLessonHalf: 'all', tbOrder: 'original', tbLevel: '', includeCognitive: false };

VIEWS.paper = {
  title: '纸笔试卷',
  render() {
    const assigned = STATE.assignments.slice().sort((a, b) => b.createdAt - a.createdAt);
    return `
    ${pageHead('生成可打印听写卷', '每套卷子有唯一任务 ID 和标准答案。写完拍照上传，系统按题号自动匹配。', `<button class="btn" id="paper-print" ${assigned.length ? '' : 'disabled'}>${icon('printer')} 打印当前卷</button>`)}
    <div class="grid" style="grid-template-columns:minmax(0,360px) minmax(0,1fr);align-items:start">
      <div class="card no-print">
        <div class="card-h"><h3>试卷设置</h3></div>
        <div class="card-b stack" style="gap:13px">
          <div class="field"><label>试卷标题</label><input class="input" id="pp-title" value="${esc(PAPER_OPTS.title)}"></div>
          <div class="field"><label>词库范围</label><select class="select" id="pp-source">
            <option value="all" ${PAPER_OPTS.source === 'all' ? 'selected' : ''}>全部单词</option>
            <option value="favorites" ${PAPER_OPTS.source === 'favorites' ? 'selected' : ''}>收藏单词</option>
            <option value="category" ${PAPER_OPTS.source === 'category' ? 'selected' : ''}>按分类选择</option>
            <option value="mistakes" ${PAPER_OPTS.source === 'mistakes' ? 'selected' : ''}>错题本</option>
            <option value="textbook" ${PAPER_OPTS.source === 'textbook' ? 'selected' : ''}>教材词库</option>
          </select></div>
          <div class="field" id="pp-cat-field" style="${PAPER_OPTS.source === 'category' ? '' : 'display:none'}"><label>选择分类</label><select class="select" id="pp-category">${allCategories().map(c => `<option ${PAPER_OPTS.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
          <div class="field full" id="pp-tb-fields" style="${PAPER_OPTS.source === 'textbook' ? '' : 'display:none'}">
            ${STATE.textbooks.length ? (() => {
              const tb = TB.getBook(PAPER_OPTS.textbookId) || STATE.textbooks[0];
              const lessons = tb ? TB.lessons(tb) : [];
              return `<div class="form-grid">
                <div class="field"><label>教材</label><select class="select" id="pp-textbook">${STATE.textbooks.map(b => `<option value="${b.id}" ${tb && tb.id === b.id ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select></div>
                <div class="field"><label>Part</label><select class="select" id="pp-tb-part"><option value="">全部 Part</option>${tb ? TB.parts(tb).map(p => `<option value="${p.id}" ${PAPER_OPTS.tbPart === p.id ? 'selected' : ''}>${esc(p.title)}</option>`).join('') : ''}</select></div>
                <div class="field"><label>起始 Lesson</label><select class="select" id="pp-tb-from"><option value="">第一个</option>${lessons.map(l => `<option value="${l.id}" ${PAPER_OPTS.tbLessonFrom === l.id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select></div>
                <div class="field"><label>结束 Lesson</label><select class="select" id="pp-tb-to"><option value="">最后一个</option>${lessons.map(l => `<option value="${l.id}" ${PAPER_OPTS.tbLessonTo === l.id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select></div>
                <div class="field"><label>每课分段</label><select class="select" id="pp-tb-half">
                  <option value="all" ${PAPER_OPTS.tbLessonHalf !== 'first' && PAPER_OPTS.tbLessonHalf !== 'second' ? 'selected' : ''}>整课</option>
                  <option value="first" ${PAPER_OPTS.tbLessonHalf === 'first' ? 'selected' : ''}>前半</option>
                  <option value="second" ${PAPER_OPTS.tbLessonHalf === 'second' ? 'selected' : ''}>后半</option>
                </select></div>
                <div class="field"><label>顺序</label><select class="select" id="pp-tb-order"><option value="original" ${PAPER_OPTS.tbOrder === 'original' ? 'selected' : ''}>原书顺序</option><option value="random" ${PAPER_OPTS.tbOrder === 'random' ? 'selected' : ''}>随机抽取</option></select></div>
                <div class="field"><label>词汇等级</label><select class="select" id="pp-tb-level"><option value="">全部等级</option>${tb ? TB.levels(tb).map(lv => `<option value="${esc(lv)}" ${PAPER_OPTS.tbLevel === lv ? 'selected' : ''}>${esc(lv)}</option>`).join('') : ''}</select></div>
                <div class="field"><label>认知词表</label><label class="check"><input type="checkbox" id="pp-tb-cognitive" ${PAPER_OPTS.includeCognitive ? 'checked' : ''}><span>包含 Part IV 认知词汇</span></label></div>
              </div><div class="hint" style="margin-top:6px">每道题会保存 bookId、lessonId、wordId 与题号，批改时按任务 ID 匹配。</div>`;
            })() : '<div class="explain">还没有教材，请先到教材中心导入。</div>'}
          </div>
          <div class="field"><label>题型</label><select class="select" id="pp-type">
            <option value="zh" ${PAPER_OPTS.type === 'zh' ? 'selected' : ''}>中文释义 → 写英语（可独立完成）</option>
            <option value="en" ${PAPER_OPTS.type === 'en' ? 'selected' : ''}>英语单词 → 写中文</option>
            <option value="phrase" ${PAPER_OPTS.type === 'phrase' ? 'selected' : ''}>中文提示 → 写词组</option>
            <option value="listen" ${PAPER_OPTS.type === 'listen' ? 'selected' : ''}>听力提示（网页播放，纸上只写答案）</option>
            <option value="mixed" ${PAPER_OPTS.type === 'mixed' ? 'selected' : ''}>混合题型</option>
          </select></div>
          <div class="form-grid">
            <div class="field"><label>题目数量</label><select class="select" id="pp-count">${[10, 15, 20, 25, 30, 40, 50].map(n => `<option ${PAPER_OPTS.count === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
            <div class="field"><label>每页题目</label><select class="select" id="pp-per">${[8, 10, 12, 15, 20].map(n => `<option ${PAPER_OPTS.perPage === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
          </div>
          <label class="check"><input type="checkbox" id="pp-num" ${PAPER_OPTS.showNumber ? 'checked' : ''}><span>显示题号（强烈建议，便于 OCR 对应）</span></label>
          <label class="check"><input type="checkbox" id="pp-blanks" ${PAPER_OPTS.blanks ? 'checked' : ''}><span>在题目后提供答题横线</span></label>
          <label class="check"><input type="checkbox" id="pp-ans" ${PAPER_OPTS.includeAnswerSheet ? 'checked' : ''}><span>生成独立答题纸页</span></label>
          <button class="btn primary" id="pp-generate">${icon('sparkles')} 生成试卷</button>
          <div class="hint">生成后会保存标准答案。打印时请选择 A4、纵向、默认边距。</div>
        </div>
      </div>
      <div id="paper-preview">${assigned.length ? renderPaperPreview(assigned[0]) : emptyState('还没有生成试卷', '设置左侧参数，点击“生成试卷”即可预览。')}</div>
    </div>
    ${assigned.length ? `<div class="card no-print" style="margin-top:16px">
      <div class="card-h"><h3>已生成的任务</h3><span class="small muted">共 ${assigned.length} 套</span></div>
      <div class="table-wrap" style="border:0;border-radius:0"><table class="table"><thead><tr><th>任务 ID</th><th>标题</th><th>题数</th><th>生成时间</th><th></th></tr></thead>
      <tbody>${assigned.slice(0, 8).map(a => `<tr><td class="mono small">${esc(a.taskId)}</td><td>${esc(a.title)}</td><td>${a.items.length}</td><td class="small muted">${fmtDate(a.createdAt, true)}</td>
        <td style="text-align:right"><button class="btn sm ghost" data-paper-load="${a.id}">预览</button><button class="btn sm soft" data-paper-ocr="${a.id}">去批改</button></td></tr>`).join('')}</tbody></table></div>
    </div>` : ''}`;
  },
  mount() {
    [['#pp-title', 'title', String], ['#pp-source', 'source', String], ['#pp-category', 'category', String], ['#pp-type', 'type', String], ['#pp-count', 'count', Number], ['#pp-per', 'perPage', Number]].forEach(([sel, k, cast]) => {
      const el = $(sel); if (el) el.addEventListener('change', () => {
        PAPER_OPTS[k] = cast(el.value);
        if (k === 'source') {
          const f = $('#pp-cat-field'); if (f) f.style.display = el.value === 'category' ? '' : 'none';
          const t = $('#pp-tb-fields'); if (t) t.style.display = el.value === 'textbook' ? '' : 'none';
          if (el.value === 'textbook') renderRoute();
        }
      });
    });
    $('#pp-textbook')?.addEventListener('change', e => { PAPER_OPTS.textbookId = e.target.value; PAPER_OPTS.tbPart = ''; PAPER_OPTS.tbLessonIds = []; PAPER_OPTS.tbLessonFrom = ''; PAPER_OPTS.tbLessonTo = ''; PAPER_OPTS.tbLevel = ''; renderRoute(); });
    $('#pp-tb-part')?.addEventListener('change', e => { PAPER_OPTS.tbPart = e.target.value; PAPER_OPTS.tbLessonIds = []; });
    $('#pp-tb-from')?.addEventListener('change', e => { PAPER_OPTS.tbLessonFrom = e.target.value; PAPER_OPTS.tbLessonIds = []; });
    $('#pp-tb-order')?.addEventListener('change', e => { PAPER_OPTS.tbOrder = e.target.value; });
    $('#pp-tb-level')?.addEventListener('change', e => { PAPER_OPTS.tbLevel = e.target.value; });
    $('#pp-tb-to')?.addEventListener('change', e => { PAPER_OPTS.tbLessonTo = e.target.value; PAPER_OPTS.tbLessonIds = []; });
    $('#pp-tb-half')?.addEventListener('change', e => { PAPER_OPTS.tbLessonHalf = e.target.value; });
    $('#pp-tb-cognitive')?.addEventListener('change', e => { PAPER_OPTS.includeCognitive = e.target.checked; });
    [['#pp-num', 'showNumber'], ['#pp-blanks', 'blanks'], ['#pp-ans', 'includeAnswerSheet']].forEach(([sel, k]) => {
      const el = $(sel); if (el) el.addEventListener('change', () => { PAPER_OPTS[k] = el.checked; });
    });
    $('#pp-generate')?.addEventListener('click', () => {
      PAPER_OPTS.title = $('#pp-title')?.value.trim() || '英语听写练习';
      generatePaper(PAPER_OPTS);
    });
    $('#paper-print')?.addEventListener('click', () => window.print());
    $$('[data-paper-load]').forEach(b => b.addEventListener('click', () => {
      const a = STATE.assignments.find(x => x.id === b.dataset.paperLoad);
      if (a) { $('#paper-preview').innerHTML = renderPaperPreview(a); }
    }));
    $$('[data-paper-ocr]').forEach(b => b.addEventListener('click', () => {
      sessionStorage.setItem('evlab.ocr.assignment', b.dataset.paperOcr); location.hash = '#/ocr';
    }));
  }
};

function paperPool(source, category) {
  if (source === 'favorites') return STATE.words.filter(w => w.favorite);
  if (source === 'mistakes') { const ids = STATE.mistakes.filter(m => m.type === 'word').map(m => m.refId); return STATE.words.filter(w => ids.includes(w.id)); }
  if (source === 'category') return STATE.words.filter(w => (w.category || []).includes(category || '四级词汇'));
  return STATE.words;
}

async function generatePaper(opts) {
  let pool = [];
  let tbBook = null; let tbEntries = [];
  if (opts.source === 'textbook') {
    tbBook = TB.getBook(opts.textbookId) || STATE.textbooks[0];
    if (!tbBook) { toast('还没有教材', 'warn'); return; }
    let lessonIds = Array.isArray(opts.tbLessonIds) ? opts.tbLessonIds.filter(Boolean) : [];
    if (!lessonIds.length && (opts.tbLessonFrom || opts.tbLessonTo)) {
      const all = TB.lessons(tbBook); let a = all.findIndex(l => l.id === opts.tbLessonFrom); let b = all.findIndex(l => l.id === opts.tbLessonTo);
      if (a < 0) a = 0; if (b < 0) b = all.length - 1; if (a > b) [a, b] = [b, a];
      lessonIds = all.slice(a, b + 1).map(l => l.id);
    }
    const lessonHalf = opts.tbLessonHalf === 'first' || opts.tbLessonHalf === 'second' ? opts.tbLessonHalf : '';
    tbEntries = await TB.studyEntries(tbBook.id, { partId: opts.tbPart, lessonIds, level: opts.tbLevel, lessonHalf, includeCognitive: !!opts.includeCognitive, mode: opts.tbOrder === 'random' ? 'random' : 'original' });
    if (!tbEntries.length) {
      let why = '教材范围没有已确认词条，请先完成校对';
      const base = await TB.studyEntries(tbBook.id, { partId: opts.tbPart, lessonIds, level: opts.tbLevel, mode: 'original' });
      if (!base.length && !opts.includeCognitive) {
        const withCog = await TB.studyEntries(tbBook.id, { partId: opts.tbPart, lessonIds, level: opts.tbLevel, includeCognitive: true, mode: 'original' });
        if (withCog.length) why = '所选范围属于 Part IV 认知词汇，请勾选“包含 Part IV 认知词汇”';
      }
      if (why.startsWith('教材范围没有') && lessonHalf) why = '这一段没有可用词条：换“前半/后半”，或把“每课分段”改为整课';
      toast(why, 'warn', 6000); return;
    }
    pool = tbEntries.map(e => wordById(e.masterWordId)).filter(Boolean);
  } else {
    pool = paperPool(opts.source, opts.category);
  }
  let items = [];
  const entryFor = (w) => tbEntries.find(e => e.masterWordId === w.id);
  const metaFor = (w) => {
    const e = entryFor(w);
    return e ? { bookId: tbBook.id, bookTitle: tbBook.title, lessonId: e.lessonId || '', lessonTitle: e.lessonTitle || '', entryId: e.id } : {};
  };
  if (opts.type === 'phrase') {
    let ps = STATE.phrases.slice();
    const allow = new Set(pool.map(w => w.word));
    if (allow.size) ps = ps.filter(p => allow.has(p.word));
    ps = shuffle(ps).slice(0, opts.count);
    if (!ps.length) { toast('当前范围没有可用词组，请更换词库范围或题型', 'warn', 4000); return; }
    items = ps.map(p => ({ prompt: p.zh, answer: p.phrase, type: 'word', refId: p.id, kind: 'phrase', note: p.structure, ...(tbBook ? { bookId: tbBook.id, bookTitle: tbBook.title } : {}) }));
  } else {
    if (opts.type === 'mixed') pool = shuffle(pool);
    const ws = (opts.source === 'textbook' ? pool.slice(0, opts.count) : shuffle(pool).slice(0, opts.count));
    ws.forEach(w => {
      let t = opts.type;
      if (t === 'mixed') t = Math.random() < 0.5 ? 'zh' : 'en';
      const meta = metaFor(w);
      if (t === 'listen') items.push({ prompt: '（由网页播放）', answer: w.word, type: 'word', refId: w.id, kind: 'word', listen: true, note: w.pos, ...meta });
      else if (t === 'en') items.push({ prompt: w.word, answer: w.meaning, type: 'zh', refId: w.id, kind: 'word', note: w.pos, ...meta });
      else items.push({ prompt: w.meaning, answer: w.word, type: 'word', refId: w.id, kind: 'word', note: w.pos, ...meta });
    });
  }
  if (!items.length) { toast('当前范围没有可用题目', 'warn'); return; }
  const taskId = 'EVL-' + todayKey().replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
  const assignment = {
    id: uid('asg'), taskId, title: opts.title || '英语听写练习', createdAt: Date.now(), type: opts.type,
    count: items.length, perPage: opts.perPage, showNumber: opts.showNumber, blanks: opts.blanks,
    includeAnswerSheet: opts.includeAnswerSheet, source: opts.source, category: opts.category,
    textbookId: tbBook ? tbBook.id : '', bookId: tbBook ? tbBook.id : '', bookTitle: tbBook ? tbBook.title : '',
    items: items.map((it, i) => ({ no: i + 1, ...it }))
  };
  STATE.assignments.push(assignment);
  await DB.put('assignments', assignment);
  toast('试卷已生成，任务 ID：' + taskId, 'ok', 4000);
  renderRoute();
  setTimeout(() => { const p = $('#paper-preview'); if (p) p.innerHTML = renderPaperPreview(assignment); }, 0);
}

function renderPaperPreview(a) {
  const chunks = [];
  for (let i = 0; i < a.items.length; i += (a.perPage || 10)) chunks.push(a.items.slice(i, i + (a.perPage || 10)));
  return `<div id="print-root">
    <div class="row no-print" style="margin-bottom:10px"><span class="badge ok">已保存</span><span class="mono small">${esc(a.taskId)}</span><span class="spacer"></span>
      ${a.type === 'listen' ? `<button class="btn sm primary" data-paper-audio="${a.id}">${icon('headphones')} 播放听力</button>` : ''}
      <button class="btn sm" data-print-paper>${icon('printer')} 打印</button><button class="btn sm soft" data-paper-ocr="${a.id}">${icon('camera')} 完成后批改</button></div>
    ${chunks.map((chunk, pi) => `<div class="paper-sheet">
      <div class="print-head"><div><div class="print-title">${esc(a.title)}</div><div class="small muted">${a.type === 'listen' ? '听力提示卷' : '纸笔听写卷'}</div></div>
        <div class="print-meta">任务 ID：${esc(a.taskId)}<br>日期：${fmtDate(a.createdAt)}<br>第 ${pi + 1} / ${chunks.length} 页</div></div>
      <div class="print-note">${a.bookTitle ? `<div style="margin-bottom:4px"><b>教材：</b>${esc(a.bookTitle)}</div>` : ''}<b>说明：</b>${a.type === 'listen' ? '请打开网页 “英语听写 / 纸笔模式” 播放对应任务，听到后把答案写在答题纸上。' : '在答题纸上按题号写出答案。请保持题号清晰，便于拍照识别。'} 本卷共 ${a.items.length} 题。</div>
      <div class="q-list">
        ${chunk.map(it => `<div class="q-item"><div class="q-num">${a.showNumber ? it.no + '.' : ''}</div><div class="q-body">
          <span class="${it.type === 'zh' ? '' : 'en'}">${esc(it.prompt)}</span>
          ${a.blanks && !it.listen ? ' <span class="q-blank"></span>' : ''}
        </div></div>`).join('')}
      </div>
      <div class="print-foot"><span>English Vocabulary Lab · 个人学习用卷</span><span>${esc(a.taskId)}</span></div>
    </div>`).join('')}
    ${a.includeAnswerSheet ? `<div class="paper-sheet">
      <div class="print-head"><div><div class="print-title">答题纸</div><div class="small muted">${esc(a.title)}</div></div><div class="print-meta">任务 ID：${esc(a.taskId)}<br>姓名：____________<br>日期：____________</div></div>
      <div class="ans-grid">
        ${a.items.map(it => `<div class="ans-item"><div class="ans-num">${it.no}.</div><div class="ans-line"></div></div>`).join('')}
      </div>
      <div class="print-foot"><span>请按题号作答，不要打乱顺序。</span><span>${esc(a.taskId)}</span></div>
    </div>` : ''}
  </div>`;
}

/* 听力试卷播放器：只报题号，不显示答案 */
function openPaperAudio(a) {
  if (!a || !a.items?.length) return;
  let idx = 0, auto = true, showAnswer = false, accent = SETTINGS.accent, rate = SETTINGS.rate, token = 0;
  const total = a.items.length;
  const host = openModal({
    title: `听力播放 · ${a.taskId}`,
    body: `<div class="progress" style="margin-bottom:14px"><i id="pa-bar" style="width:0%"></i></div>
      <div class="prompt-box" style="min-height:200px">
        <div class="prompt-sub">第 <span id="pa-cur">1</span> / ${total} 题</div>
        <div id="pa-num" style="font-size:52px;font-weight:750;letter-spacing:.04em;font-variant-numeric:tabular-nums">01</div>
        <div id="pa-answer" class="small muted" style="min-height:20px"></div>
        <button class="btn primary lg" id="pa-play" style="margin-top:10px">${icon('volume')} 播放本题</button>
        <div class="tiny muted">每题默认播放一次，可手动重播。答案默认隐藏。</div>
      </div>
      <div class="row wrap" style="margin-top:14px;gap:8px">
        <button class="btn" id="pa-prev" disabled>${icon('chevronLeft')} 上一题</button>
        <button class="btn" id="pa-next">下一题 ${icon('chevronRight')}</button>
        <span class="spacer"></span>
        <label class="check"><input type="checkbox" id="pa-auto" checked><span class="small">自动连续播放</span></label>
        <label class="check"><input type="checkbox" id="pa-show"><span class="small">显示答案</span></label>
      </div>
      <div class="row wrap" style="margin-top:10px;gap:10px">
        <div class="field" style="flex:1;min-width:130px"><label>口音</label><select class="select sm" id="pa-accent"><option value="us">美式</option><option value="uk">英式</option></select></div>
        <div class="field" style="flex:1;min-width:130px"><label>语速</label><select class="select sm" id="pa-rate">${Array.from(new Set([0.6, 0.8, 1.0, 1.2, +SETTINGS.rate])).sort((a,b)=>a-b).map(r => `<option value="${r}" ${+SETTINGS.rate === r ? 'selected' : ''}>${r.toFixed(1)}×</option>`).join('')}</select></div>
      </div>`,
    footer: `<button class="btn" data-modal-close>关闭</button><span class="spacer"></span><button class="btn primary" id="pa-start">${icon('play')} 从第 1 题开始</button>`
  });
  const update = () => {
    $('#pa-cur', host).textContent = idx + 1;
    $('#pa-num', host).textContent = String(a.items[idx].no).padStart(2, '0');
    $('#pa-bar', host).style.width = ((idx + 1) / total * 100) + '%';
    $('#pa-answer', host).textContent = showAnswer ? `答案：${a.items[idx].answer}` : '（答案已隐藏）';
    $('#pa-prev', host).disabled = idx === 0;
    $('#pa-next', host).disabled = idx === total - 1;
  };
  const play = async () => {
    if (!document.body.contains(host)) return;
    const my = ++token;
    await Speech.playWord(a.items[idx].answer, { lang: accent, rate, times: 1 });
    if (my !== token || !document.body.contains(host)) return;
    if (auto && idx < total - 1) {
      setTimeout(() => {
        if (my !== token || !document.body.contains(host)) return;
        idx++; update(); play();
      }, 1100);
    }
  };
  $('#pa-play', host).addEventListener('click', play);
  $('#pa-start', host).addEventListener('click', () => { idx = 0; update(); play(); });
  $('#pa-prev', host).addEventListener('click', () => { if (idx > 0) { idx--; update(); } });
  $('#pa-next', host).addEventListener('click', () => { if (idx < total - 1) { idx++; update(); } });
  $('#pa-auto', host).addEventListener('change', e => { auto = e.target.checked; });
  $('#pa-show', host).addEventListener('change', e => { showAnswer = e.target.checked; update(); });
  $('#pa-accent', host).addEventListener('change', e => { accent = e.target.value; });
  $('#pa-rate', host).addEventListener('change', e => { rate = +e.target.value; });
  update();
}
