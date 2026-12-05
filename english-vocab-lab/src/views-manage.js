/* ============================================================
   错题本 / 间隔复习 / 个人词库与导入导出
   ============================================================ */

function mistakeTypeLabel(t) {
  return { word: '单词', phrase: '词组', sentence: '句子', synonym: '辨析' }[t] || '单词';
}

function mistakeSourceText(m) {
  const w = m.type === 'word' ? wordById(m.refId) : null;
  const p = m.type === 'phrase' ? phraseById(m.refId) : null;
  if (w) return { title: w.word, sub: w.meaning, href: '#/word/' + w.id };
  if (p) return { title: p.phrase, sub: p.zh, href: '#/collocations' };
  return { title: m.prompt || m.answer, sub: m.answer, href: '' };
}

VIEWS.mistakes = {
  title: '错题本',
  render() {
    const [type, setType] = [MISTAKE_FILTER.type, null];
    let list = STATE.mistakes.slice().sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
    if (MISTAKE_FILTER.type !== '全部') list = list.filter(m => m.type === MISTAKE_FILTER.type);
    if (MISTAKE_FILTER.status === 'shaky') list = list.filter(m => m.status === 'shaky');
    if (MISTAKE_FILTER.status === 'due') list = list.filter(m => (m.dueAt || 0) <= Date.now());
    if (MISTAKE_FILTER.status === 'mastered') list = list.filter(m => m.status === 'mastered');
    if (MISTAKE_FILTER.book) list = list.filter(m => m.bookId === MISTAKE_FILTER.book || (m.bookSources || []).some(x => x.bookId === MISTAKE_FILTER.book));
    if (MISTAKE_FILTER.lesson) {
      const [bid, lid] = MISTAKE_FILTER.lesson.split('::');
      list = list.filter(m => (m.bookId === bid && m.lessonId === lid) || (m.bookSources || []).some(x => x.bookId === bid && x.lessonId === lid));
    }
    const q = MISTAKE_FILTER.q.trim().toLowerCase();
    if (q) list = list.filter(m => (m.prompt + m.answer).toLowerCase().includes(q));
    const due = SRS.due();
    const lessonOpts = []; const seenLesson = new Set();
    STATE.mistakes.forEach(m => {
      const srcs = [{ bookId: m.bookId, bookTitle: m.bookTitle, lessonId: m.lessonId, lessonTitle: m.lessonTitle }, ...(m.bookSources || [])];
      srcs.forEach(sc => {
        if (!sc.bookId || !sc.lessonId) return;
        const k = sc.bookId + '::' + sc.lessonId;
        if (seenLesson.has(k)) return;
        seenLesson.add(k); lessonOpts.push({ k, ...sc });
      });
    });
    return `
    ${pageHead('错题本', '只有规则判定为错误的答案才会进入这里。OCR 误识别不会计入。', `<button class="btn primary" data-nav="#/review">${icon('refresh')} 开始复习</button>`)}
    <div class="grid g4" style="margin-bottom:16px">
      ${statCard('错题总数', STATE.mistakes.length, `单词 ${STATE.mistakes.filter(m => m.type === 'word').length} · 词组 ${STATE.mistakes.filter(m => m.type === 'phrase').length}`, { icon: 'alert' })}
      ${statCard('今日待复习', due.length, '到期项目优先出现', { icon: 'clock' })}
      ${statCard('尚未掌握', STATE.mistakes.filter(m => m.status === 'shaky').length, '答错后重置间隔', { icon: 'target' })}
      ${statCard('已攻克', STATE.mistakes.filter(m => m.status === 'mastered').length, '连续 4 次正确', { icon: 'check' })}
    </div>
    <div class="card pad" style="margin-bottom:14px">
      <div class="row wrap" style="gap:10px">
        <div class="search-wrap" style="flex:1;min-width:200px">${icon('search')}<input class="input" id="mk-search" placeholder="搜索题目或答案…" value="${esc(MISTAKE_FILTER.q)}"></div>
        <select class="select" id="mk-type" style="width:auto">${['全部', 'word', 'phrase', 'sentence', 'synonym'].map(t => `<option value="${t}" ${MISTAKE_FILTER.type === t ? 'selected' : ''}>${t === '全部' ? '全部类型' : mistakeTypeLabel(t)}</option>`).join('')}</select>
        <select class="select" id="mk-book" style="width:auto"><option value="">全部教材</option>${STATE.textbooks.map(b => `<option value="${b.id}" ${MISTAKE_FILTER.book === b.id ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select>
        <select class="select" id="mk-lesson" style="width:auto"><option value="">全部 Lesson</option>${lessonOpts.map(o => `<option value="${esc(o.k)}" ${MISTAKE_FILTER.lesson === o.k ? 'selected' : ''}>${esc(o.bookTitle || '教材')} · ${esc(o.lessonTitle || '未命名课程')}</option>`).join('')}</select>
        <select class="select" id="mk-status" style="width:auto">
          <option value="全部" ${MISTAKE_FILTER.status === '全部' ? 'selected' : ''}>全部状态</option>
          <option value="due" ${MISTAKE_FILTER.status === 'due' ? 'selected' : ''}>今日到期</option>
          <option value="shaky" ${MISTAKE_FILTER.status === 'shaky' ? 'selected' : ''}>尚未掌握</option>
          <option value="mastered" ${MISTAKE_FILTER.status === 'mastered' ? 'selected' : ''}>已攻克</option>
        </select>
      </div>
    </div>
    ${list.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>词条</th><th>题目 / 答案</th><th>类型</th><th class="num">错误</th><th>最近错误</th><th>下次复习</th><th>状态</th><th></th></tr></thead>
      <tbody>${list.map(m => {
        const info = mistakeSourceText(m);
        const srcList = (m.bookSources && m.bookSources.length)
          ? m.bookSources.map(x => `${x.bookTitle || '教材'} · ${x.lessonTitle || '未归属课程'}`)
          : (m.bookTitle ? [`${m.bookTitle} · ${m.lessonTitle || '未归属课程'}`] : []);
        const srcLabel = Array.from(new Set(srcList)).join('；');
        const dueIn = daysFromNow(m.dueAt || Date.now());
        return `<tr>
          <td><div style="font-weight:600">${esc(info.title)}</div><div class="tiny muted">${esc(info.sub)}</div>${srcLabel ? `<div class="tiny" style="margin-top:2px;color:var(--purple);max-width:260px">${esc(srcLabel)}</div>` : ''}</td>
          <td class="small"><div class="en" style="max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.prompt || '—')}</div><div class="tiny muted">→ ${esc(m.answer)}</div></td>
          <td><span class="badge">${mistakeTypeLabel(m.type)}</span></td>
          <td class="num"><b style="color:var(--red)">${m.wrongCount}</b></td>
          <td class="small muted">${fmtRelative(m.lastAt)}</td>
          <td class="small ${dueIn <= 0 ? 'badge bad' : 'muted'}" style="${dueIn <= 0 ? '' : ''}">${dueIn <= 0 ? '已到期' : dueIn === 1 ? '明天' : `${dueIn} 天后`}</td>
          <td>${m.status === 'mastered' ? '<span class="badge ok">已攻克</span>' : m.status === 'basic' ? '<span class="badge warn">基本掌握</span>' : '<span class="badge bad">尚未掌握</span>'}</td>
          <td style="text-align:right;white-space:nowrap">
            ${info.href ? `<a class="btn sm ghost" href="${info.href}">查看</a>` : ''}
            ${m.bookId && m.lessonId ? `<button class="btn sm ghost" data-mk-lesson="${m.id}" title="重听本课错词">${icon('headphones')}</button>` : ''}
            <button class="btn sm ghost" data-mk-del="${m.id}" title="移除">${icon('trash')}</button>
          </td>
        </tr>`;
      }).join('')}</tbody></table></div>`
      : emptyState('错题本是空的', '完成听写或练习后，答错的词会自动出现在这里。', `<button class="btn" data-nav="#/dictation">去听写</button>`)}`;
  },
  mount() {
    const s = $('#mk-search');
    if (s) s.addEventListener('input', debounce(() => { MISTAKE_FILTER.q = s.value; renderRoute(); setTimeout(() => { const i = $('#mk-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 200));
    $('#mk-type')?.addEventListener('change', e => { MISTAKE_FILTER.type = e.target.value; renderRoute(); });
    $('#mk-status')?.addEventListener('change', e => { MISTAKE_FILTER.status = e.target.value; renderRoute(); });
    $('#mk-book')?.addEventListener('change', e => { MISTAKE_FILTER.book = e.target.value; MISTAKE_FILTER.lesson = ''; renderRoute(); });
    $('#mk-lesson')?.addEventListener('change', e => { MISTAKE_FILTER.lesson = e.target.value; if (e.target.value) MISTAKE_FILTER.book = e.target.value.split('::')[0]; renderRoute(); });
    $$('[data-mk-lesson]').forEach(b => b.addEventListener('click', () => {
      const m = STATE.mistakes.find(x => x.id === b.dataset.mkLesson); if (!m) return;
      const ids = STATE.mistakes.filter(x => x.bookId === m.bookId && x.lessonId === m.lessonId && x.refId).map(x => x.refId);
      const opts = Object.assign({}, dictOptions(), {
        source: 'textbook', textbookId: m.bookId, tbPart: '', tbLessonIds: [m.lessonId],
        tbMistakeWordIds: [...new Set(ids)], tbOrder: 'original', mode: 'en', count: Math.max(1, new Set(ids).size), shuffle: false
      });
      sessionStorage.setItem('evlab.dict.options', JSON.stringify(opts));
      location.hash = '#/dictation';
    }));
    $$('[data-mk-del]').forEach(b => b.addEventListener('click', async () => {
      if (!await confirmDialog('从错题本移除这一项？复习进度会一并清除。', { danger: true, okText: '移除' })) return;
      STATE.mistakes = STATE.mistakes.filter(x => x.id !== b.dataset.mkDel);
      await DB.del('mistakes', b.dataset.mkDel);
      toast('已移除', 'ok'); renderRoute();
    }));
  }
};
let MISTAKE_FILTER = { type: '全部', status: '全部', q: '', book: '', lesson: '' };

/* ---------------- Review ---------------- */
let REVIEW = null;

VIEWS.review = {
  title: '间隔复习',
  render() {
    if (REVIEW) return REVIEW.stage === 'result' ? renderReviewResult() : renderReviewQuestion();
    const due = SRS.due();
    const shaky = visibleMistakes(STATE.mistakes.filter(m => m.status === 'shaky'));
    const favs = visibleWords().filter(w => w.favorite);
    const intervals = SRS_INTERVALS.map((d, i) => `${d === 0 ? '当天' : '第 ' + d + ' 天'}`).join(' → ');
    return `
    ${pageHead('间隔复习', '答对会逐步拉长间隔，答错会重置并提高优先级。复习内容来自真实答题记录，而不是随机抽查。', `<button class="btn" data-nav="#/mistakes">${icon('alert')} 错题本</button>`)}
    <div class="grid g4" style="margin-bottom:16px">
      ${statCard('今日到期', due.length, '建议先清空这一组', { icon: 'clock', accent: due.length > 0 })}
      ${statCard('尚未掌握', shaky.length, '答错过的项目', { icon: 'alert' })}
      ${statCard('收藏单词', favs.length, '可单独复习', { icon: 'star' })}
      ${statCard('累计错题', visibleMistakes(STATE.mistakes).length, `已攻克 ${visibleMistakes(STATE.mistakes).filter(m => m.status === 'mastered').length}`, { icon: 'target' })}
    </div>
    <div class="grid" style="grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)">
      <div class="card">
        <div class="card-h"><h3>选择复习队列</h3></div>
        <div class="card-b stack" style="gap:10px">
          <button class="mode-card" data-review="due" style="width:100%"><div class="row"><b style="flex:1">今日待复习</b><span class="badge ${due.length ? 'bad' : 'ok'}">${due.length}</span></div><span>按到期时间排序，优先处理最久未复习的项目。</span></button>
          <button class="mode-card" data-review="all" style="width:100%"><div class="row"><b style="flex:1">错题复习</b><span class="badge">${STATE.mistakes.length}</span></div><span>全部错题，包含尚未到期的项目。</span></button>
          <button class="mode-card" data-review="shaky" style="width:100%"><div class="row"><b style="flex:1">历史错题复习</b><span class="badge">${shaky.length}</span></div><span>只练“尚未掌握”，通常是最需要重复的一组。</span></button>
          <button class="mode-card" data-review="favorites" style="width:100%"><div class="row"><b style="flex:1">收藏复习</b><span class="badge">${favs.length}</span></div><span>复习你手动收藏的单词。</span></button>
          <button class="mode-card" data-review="random" style="width:100%"><div class="row"><b style="flex:1">随机复习</b><span class="badge">10</span></div><span>从词库随机抽取 10 个词，用于保持手感。</span></button>
          <button class="mode-card" data-review="history" style="width:100%"><div class="row"><b style="flex:1">高频错词</b><span class="badge">${STATE.mistakes.filter(m => m.wrongCount >= 2).length}</span></div><span>错误次数 ≥ 2 的项目，按错误次数排序。</span></button>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><h3>当前到期</h3><span class="small muted">${due.length} 项</span></div>
        <div class="card-b">
          ${due.length ? `<div class="stack" style="gap:8px">${due.slice(0, 8).map(m => { const info = mistakeSourceText(m); return `<div class="row" style="gap:8px">
            <div style="flex:1;min-width:0"><b class="en" style="font-size:13px">${esc(info.title)}</b><div class="tiny muted">${esc(m.prompt || '').slice(0, 48)}</div></div>
            <span class="badge bad">错 ${m.wrongCount} 次</span>
            ${info.href ? `<a class="btn sm ghost" href="${info.href}">${icon('chevronRight')}</a>` : ''}
          </div>`; }).join('')}</div>` : `<div class="empty" style="padding:24px 6px">${icon('check')}<div class="empty-title">今天没有到期项</div><div class="tiny">可以做一组新听写，或复习收藏词。</div></div>`}
        </div>
      </div>
    </div>
    <div class="card pad" style="margin-top:16px">
      <div class="row wrap" style="gap:10px;align-items:flex-start"><span class="badge info">复习节奏</span><span class="small muted">${intervals}。连续答对会推进到下一档；答错重置到“当天”，并在 10 分钟后重新出现。</span></div>
    </div>`;
  },
  mount() {
    if (REVIEW) { mountReviewQuestion(); return; }
    $$('[data-review]').forEach(b => b.addEventListener('click', () => startReview(b.dataset.review)));
  }
};

function buildReviewItems(mode) {
  let list = [];
  if (mode === 'favorites') {
    list = visibleWords().filter(w => w.favorite).map(w => ({ kind: 'word', refId: w.id, prompt: w.meaning, answer: w.word, type: 'word', word: w }));
  } else if (mode === 'random') {
    list = sample(visibleWords(), 10).map(w => ({ kind: 'word', refId: w.id, prompt: w.meaning, answer: w.word, type: 'word', word: w }));
  } else {
    let ms = visibleMistakes(STATE.mistakes);
    if (mode === 'due') ms = SRS.due();
    if (mode === 'shaky') ms = ms.filter(m => m.status === 'shaky');
    if (mode === 'history') ms = ms.filter(m => m.wrongCount >= 2).sort((a, b) => b.wrongCount - a.wrongCount);
    if (mode === 'all') ms.sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0));
    list = ms.map(m => {
      const w = m.type === 'word' ? wordById(m.refId) : null;
      const p = m.type === 'phrase' ? phraseById(m.refId) : null;
      if (w) return { kind: 'word', refId: w.id, prompt: w.meaning, answer: w.word, type: 'word', word: w, mistake: m };
      if (p) return { kind: 'phrase', refId: p.id, prompt: p.zh, answer: p.phrase, type: 'word', phrase: p, mistake: m };
      if (m.type === 'sentence') return { kind: 'sentence', refId: m.refId, prompt: '听句子，写出完整内容', answer: m.answer, type: 'sentence', audio: m.answer, mistake: m };
      return { kind: m.type, refId: m.refId, prompt: m.prompt || '填写答案', answer: m.answer, type: m.type === 'synonym' ? 'word' : 'word', mistake: m };
    });
  }
  return list.slice(0, 20);
}

function startReview(mode) {
  const items = buildReviewItems(mode);
  if (!items.length) { toast(mode === 'favorites' ? '还没有收藏单词' : '这个队列暂时为空', 'warn'); return; }
  REVIEW = { mode, items: shuffle(items), idx: 0, score: 0, checked: false, given: '', stage: 'run', results: [], startedAt: Date.now() };
  renderRoute();
}

function renderReviewQuestion() {
  if (REVIEW.idx >= REVIEW.items.length) { REVIEW.stage = 'result'; return renderReviewResult(); }
  const it = REVIEW.items[REVIEW.idx];
  const modeName = { due: '今日待复习', all: '错题复习', shaky: '历史错题', favorites: '收藏复习', random: '随机复习', history: '高频错词' }[REVIEW.mode] || '复习';
  return `
  ${pageHead(modeName, `第 ${REVIEW.idx + 1} / ${REVIEW.items.length} 题 · 已答对 ${REVIEW.score} 题`, `<button class="btn ghost" id="rv-exit">${icon('x')} 结束</button>`)}
  <div style="max-width:720px;margin:0 auto">
    <div class="progress" style="margin-bottom:14px"><i style="width:${(REVIEW.idx / REVIEW.items.length) * 100}%"></i></div>
    <div class="card pad">
      <div class="qmeta"><span class="badge ${it.mistake ? 'warn' : 'info'}">${it.mistake ? `曾错 ${it.mistake.wrongCount} 次` : '主动复习'}</span><span>${it.kind === 'phrase' ? '词组' : it.kind === 'sentence' ? '整句' : '单词'}</span></div>
      ${it.kind === 'sentence' ? `<div class="prompt-box">
          <div class="prompt-sub">听句子，写出你听到的内容</div>
          <button class="btn primary lg" id="rv-play">${icon('volume')} 播放句子</button>
          <div class="tiny muted">标点差异不扣分</div>
        </div>`
        : `<div class="prompt-box">
          <div class="prompt-sub">${it.kind === 'phrase' ? '根据中文写出完整词组' : '根据中文释义写出英语单词'}</div>
          <div class="prompt-zh">${esc(it.prompt)}</div>
          ${it.word ? `<div class="tiny muted">${esc(it.word.pos || '')} · ${esc(it.word.phonetic || '')}</div>` : ''}
        </div>`}
      <div class="answer-line" style="margin-top:14px">
        <input class="answer-input" id="rv-input" autocomplete="off" spellcheck="false" placeholder="${it.type === 'sentence' ? '输入完整句子…' : '输入英文…'}" ${REVIEW.checked ? 'disabled' : ''} value="${esc(REVIEW.given)}">
        <button class="btn primary" id="rv-check" style="height:52px;min-width:82px" ${REVIEW.checked ? 'disabled' : ''}>检查</button>
      </div>
      <div class="row" style="margin-top:9px"><button class="btn sm ghost" id="rv-hint">${icon('sparkles')} 首字母</button><button class="btn sm ghost" id="rv-hear">${icon('volume')} 听发音</button><span class="spacer"></span><button class="btn sm ghost" id="rv-skip">跳过</button></div>
      ${REVIEW.checked ? renderReviewFeedback(it) : ''}
    </div>
  </div>`;
}

function renderReviewFeedback(it) {
  const ok = REVIEW.lastOk;
  const rec = REVIEW.lastRecord || null;
  const nextDays = rec ? SRS_INTERVALS[clamp(rec.interval, 0, SRS_INTERVALS.length - 1)] : null;
  const nextText = ok
    ? (rec ? `下次复习约在 ${nextDays === 0 ? '10 分钟后' : nextDays + ' 天后'}。` : '本次答对已计入词条掌握度；该项目不在错题复习队列中。')
    : '10 分钟后会重新进入待复习队列。';
  return `<div class="feedback ${ok ? 'ok' : 'bad'}" style="margin-top:14px">
    <div class="row"><b style="flex:1">${ok ? '正确' : '答案：' + esc(it.answer)}</b><span class="badge ${ok ? 'ok' : 'bad'}">${ok ? (rec ? '间隔已延长' : '已计入掌握度') : '已重置复习间隔'}</span></div>
    ${!ok ? `<div class="diff" style="margin-top:6px">${GRADING.diffHtml(it.answer, REVIEW.given)}</div>` : ''}
    <div class="small muted" style="margin-top:5px">${nextText} ${it.word ? '· ' + esc(it.word.meaning) : ''}</div>
    <div class="row" style="margin-top:10px"><button class="btn sm" id="rv-hear-answer">${icon('volume')} 听标准读音</button><span class="spacer"></span><button class="btn sm primary" id="rv-next">下一题 ${icon('arrowRight')}</button></div>
  </div>`;
}

function mountReviewQuestion() {
  if (!REVIEW) return;
  if (REVIEW.idx >= REVIEW.items.length) return;
  const it = REVIEW.items[REVIEW.idx];
  const input = $('#rv-input');
  if (input && !REVIEW.checked) {
    input.focus();
    input.addEventListener('input', () => { REVIEW.given = input.value; });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); checkReview(); } });
  }
  const play = () => {
    if (it.kind === 'sentence') Speech.speak(it.answer);
    else Speech.playWord(it.answer, { times: 1 });
  };
  $('#rv-play')?.addEventListener('click', play);
  $('#rv-hear')?.addEventListener('click', play);
  if (it.kind === 'sentence' && !REVIEW.checked) setTimeout(play, 350);
  $('#rv-check')?.addEventListener('click', checkReview);
  $('#rv-next')?.addEventListener('click', () => { REVIEW.idx++; REVIEW.checked = false; REVIEW.given = ''; REVIEW.lastRecord = null; renderRoute(); });
  $('#rv-skip')?.addEventListener('click', () => { REVIEW.idx++; REVIEW.checked = false; REVIEW.given = ''; REVIEW.lastRecord = null; renderRoute(); });
  $('#rv-exit')?.addEventListener('click', async () => {
    if (await confirmDialog('结束本组复习？已完成的记录会保留。', { okText: '结束' })) finishReview();
  });
  $('#rv-hear-answer')?.addEventListener('click', () => Speech.playWord(it.answer, { times: 1 }));
  $('#rv-hint')?.addEventListener('click', () => {
    toast('提示：' + (it.answer.slice(0, 1) + '…'), 'info');
  });
}

async function checkReview() {
  if (!REVIEW || REVIEW.checked) return;
  const it = REVIEW.items[REVIEW.idx];
  const input = $('#rv-input');
  const given = (input ? input.value : REVIEW.given || '').trim();
  if (!given) { toast('先写下答案', 'warn'); return; }
  REVIEW.given = given;
  const r = GRADING.grade({ type: it.type, answer: it.answer }, given);
  REVIEW.checked = true; REVIEW.lastOk = r.status === 'correct' || r.status === 'variant';
  if (REVIEW.lastOk) REVIEW.score++;
  REVIEW.results.push({ ok: REVIEW.lastOk, it, given, r });
  const srsType = ['word', 'phrase', 'sentence', 'synonym'].includes(it.kind) ? it.kind : 'word';
  REVIEW.lastRecord = await SRS.recordResult(
    { type: srsType, refId: it.refId, prompt: it.prompt, answer: it.answer },
    REVIEW.lastOk,
    { given, source: 'review', bookId: it.mistake?.bookId, bookTitle: it.mistake?.bookTitle, lessonId: it.mistake?.lessonId, lessonTitle: it.mistake?.lessonTitle, entryId: it.mistake?.entryId }
  ) || null;
  renderRoute();
}

async function finishReview() {
  await logSession({ kind: 'review', count: REVIEW.results.length, correct: REVIEW.score, duration: Math.round((Date.now() - REVIEW.startedAt) / 1000), ref: REVIEW.mode });
  REVIEW.stage = 'result'; renderRoute();
}

function renderReviewResult() {
  const total = REVIEW.results.length;
  const rate = total ? REVIEW.score / total : 0;
  const wrong = REVIEW.results.filter(x => !x.ok);
  return `
  ${pageHead('复习完成', `完成 ${total} 题 · 正确率 ${pct(rate)}`, `<button class="btn" id="rv-again" data-nav="#/review">${icon('refresh')} 再来一组</button><button class="btn" data-nav="#/mistakes">查看错题本</button>`)}
  <div class="card pad" style="max-width:680px;margin:0 auto;text-align:center">
    <div class="ring" style="--v:${Math.round(rate * 100)};width:104px;height:104px;flex-basis:104px;margin:0 auto 14px"><span style="font-size:22px">${Math.round(rate * 100)}%</span></div>
    <h2>${rate >= .9 ? '这一组已经很稳。' : rate >= .7 ? '还剩几个薄弱点。' : '建议明天再复习同一组。'}</h2>
    <p class="small muted">答对 ${REVIEW.score} 题，答错 ${total - REVIEW.score} 题。复习间隔已根据表现自动调整。</p>
    <div class="btn-row" style="justify-content:center;margin-top:16px"><button class="btn primary" data-nav="#/dashboard">回到首页</button><button class="btn" data-nav="#/dictation">去听写</button><button class="btn" data-nav="#/analytics">看统计</button></div>
  </div>
  ${wrong.length ? `<div class="card" style="max-width:680px;margin:16px auto 0"><div class="card-h"><h3>仍然答错</h3></div><div class="card-b stack" style="gap:7px">
    ${wrong.map(x => `<div class="result-row bad"><div class="result-mark">×</div><div style="flex:1"><b class="en">${esc(x.it.answer)}</b><div class="tiny muted">${esc(x.it.prompt)} · 你的答案 ${esc(x.given)}</div></div></div>`).join('')}
  </div></div>` : ''}`;
}

/* ---------------- My Vocabulary ---------------- */
let MYV = { q: '', cat: '全部', pos: '全部', diff: '全部', page: 1, selected: new Set() };

VIEWS.myvocab = {
  title: '个人词库',
  render() {
    const cats = ['全部', ...allCategories()];
    let list = STATE.words.filter(w => {
      if (MYV.cat !== '全部' && !(w.category || []).includes(MYV.cat)) return false;
      if (MYV.pos !== '全部' && (w.pos || '') !== MYV.pos) return false;
      if (MYV.diff !== '全部' && (w.difficulty || '') !== MYV.diff) return false;
      const q = MYV.q.trim().toLowerCase();
      return !q || [w.word, w.meaning, w.pos, (w.tags || []).join(' ')].join(' ').toLowerCase().includes(q);
    });
    const perPage = 20;
    const pages = Math.max(1, Math.ceil(list.length / perPage));
    MYV.page = clamp(MYV.page, 1, pages);
    const shown = list.slice((MYV.page - 1) * perPage, MYV.page * perPage);
    return `
    ${pageHead('个人词库', `${STATE.words.length} 个词条。可以手动添加、批量导入 CSV/JSON，或导出备份。`, `
      <button class="btn" id="mv-import-csv">${icon('upload')} 导入 CSV</button>
      <button class="btn" id="mv-import-json">${icon('upload')} 导入 JSON</button>
      <button class="btn" id="mv-bulk-add">${icon('plus')} 批量添加</button>
      <button class="btn primary" id="mv-add">${icon('plus')} 添加单词</button>`)}
    <div class="card pad" style="margin-bottom:14px">
      <div class="row wrap" style="gap:10px">
        <div class="search-wrap" style="flex:1;min-width:200px">${icon('search')}<input class="input" id="mv-search" placeholder="搜索单词、释义、词性或标签…" value="${esc(MYV.q)}"></div>
        <select class="select" id="mv-cat" style="width:auto">${cats.map(c => `<option ${MYV.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <select class="select" id="mv-pos" style="width:auto"><option value="全部">全部词性</option>${Array.from(new Set(STATE.words.map(w => w.pos).filter(Boolean))).map(p => `<option ${MYV.pos === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
        <select class="select" id="mv-diff" style="width:auto"><option value="全部">全部难度</option>${DIFFICULTIES.map(d => `<option ${MYV.diff === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
        <button class="btn" id="mv-export-csv">${icon('download')} 导出 CSV</button>
        <button class="btn" id="mv-export-json">${icon('download')} 导出 JSON</button>
      </div>
      <div class="row wrap" style="margin-top:10px;gap:8px">
        <span class="small muted">批量操作：</span>
        <button class="btn sm" id="mv-bulk-fav" disabled>${icon('star')} 收藏</button>
        <button class="btn sm" id="mv-topic" disabled>${icon('library')} 加入专题</button>
        <button class="btn sm" id="mv-bulk-dictate" disabled>${icon('headphones')} 听写所选</button>
        <button class="btn sm danger" id="mv-bulk-del" disabled>${icon('trash')} 删除</button>
        <span class="spacer"></span>
        <span class="small muted" id="mv-sel-count">已选 ${MYV.selected.size} 项</span>
      </div>
    </div>
    <div class="table-wrap">
      <table class="table">
        <thead><tr>
          <th style="width:34px"><input type="checkbox" id="mv-check-all" aria-label="全选"></th>
          <th>单词</th><th>词性</th><th>释义</th><th>分类</th><th>状态</th><th class="num">错误</th><th></th>
        </tr></thead>
        <tbody>${shown.map(w => `<tr>
          <td><input type="checkbox" data-mv-check="${w.id}" ${MYV.selected.has(w.id) ? 'checked' : ''} aria-label="选择 ${esc(w.word)}"></td>
          <td><div class="row" style="gap:6px"><a href="#/word/${w.id}" class="en" style="font-weight:650">${esc(w.word)}</a>${w.favorite ? `<span style="color:var(--amber)">${icon('star')}</span>` : ''}</div><div class="tiny muted mono">${esc(w.phonetic || '')}</div></td>
          <td class="small pos">${esc(w.pos || '—')}</td>
          <td class="small" style="max-width:280px">${esc(w.meaning || '')}</td>
          <td>${(w.category || []).slice(0, 2).map(c => `<span class="badge">${esc(c)}</span>`).join(' ') || '—'}</td>
          <td>${statusBadge(w.status || 'new')}</td>
          <td class="num">${w.stats?.wrong || 0}</td>
          <td style="text-align:right;white-space:nowrap"><button class="btn sm ghost" data-mv-edit="${w.id}">${icon('edit')}</button><button class="btn sm ghost" data-mv-del="${w.id}">${icon('trash')}</button></td>
        </tr>`).join('') || `<tr><td colspan="8">${emptyState('没有匹配的词条', '换个关键词，或点击“添加单词”。')}</td></tr>`}</tbody>
      </table>
    </div>
    <div class="row" style="justify-content:space-between;margin-top:12px">
      <span class="small muted">第 ${MYV.page} / ${pages} 页 · 共 ${list.length} 条</span>
      <div class="btn-row"><button class="btn sm" id="mv-prev" ${MYV.page <= 1 ? 'disabled' : ''}>上一页</button><button class="btn sm" id="mv-next" ${MYV.page >= pages ? 'disabled' : ''}>下一页</button></div>
    </div>
    <input type="file" id="mv-file-csv" accept=".csv,text/csv" hidden>
    <input type="file" id="mv-file-json" accept=".json,application/json" hidden>`;
  },
  mount() {
    const q = $('#mv-search');
    if (q) q.addEventListener('input', debounce(() => {
      MYV.q = q.value; MYV.page = 1; renderRoute();
      setTimeout(() => { const i = $('#mv-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0);
    }, 200));
    $('#mv-cat')?.addEventListener('change', e => { MYV.cat = e.target.value; MYV.page = 1; renderRoute(); });
    $('#mv-pos')?.addEventListener('change', e => { MYV.pos = e.target.value; MYV.page = 1; renderRoute(); });
    $('#mv-diff')?.addEventListener('change', e => { MYV.diff = e.target.value; MYV.page = 1; renderRoute(); });
    $('#mv-bulk-add')?.addEventListener('click', openBulkAdd);
    $('#mv-topic')?.addEventListener('click', createTopicFromSelection);
    $('#mv-prev')?.addEventListener('click', () => { MYV.page--; renderRoute(); });
    $('#mv-next')?.addEventListener('click', () => { MYV.page++; renderRoute(); });
    $('#mv-add')?.addEventListener('click', () => openWordEditor(null));
    $$('[data-mv-edit]').forEach(b => b.addEventListener('click', () => openWordEditor(wordById(b.dataset.mvEdit))));
    $$('[data-mv-del]').forEach(b => b.addEventListener('click', () => deleteWord(b.dataset.mvDel)));
    $$('[data-mv-check]').forEach(cb => cb.addEventListener('change', () => {
      if (cb.checked) MYV.selected.add(cb.dataset.mvCheck); else MYV.selected.delete(cb.dataset.mvCheck);
      updateBulkButtons();
    }));
    $('#mv-check-all')?.addEventListener('change', e => {
      if (e.target.checked) $$('[data-mv-check]').forEach(cb => { cb.checked = true; MYV.selected.add(cb.dataset.mvCheck); });
      else $$('[data-mv-check]').forEach(cb => { cb.checked = false; MYV.selected.delete(cb.dataset.mvCheck); });
      updateBulkButtons();
    });
    $('#mv-bulk-fav')?.addEventListener('click', async () => {
      for (const id of MYV.selected) { const w = wordById(id); if (w) { w.favorite = true; await DB.put('words', w); } }
      toast(`已收藏 ${MYV.selected.size} 个词`, 'ok'); renderRoute();
    });
    $('#mv-bulk-dictate')?.addEventListener('click', () => {
      sessionStorage.setItem('evlab.dictate.words', JSON.stringify([...MYV.selected]));
      sessionStorage.setItem('evlab.dictate.force', '1');
      location.hash = '#/dictation';
    });
    $('#mv-bulk-del')?.addEventListener('click', async () => {
      const n = MYV.selected.size;
      if (!n) return;
      if (!await confirmDialog(`删除选中的 ${n} 个词条？相关的错题记录也会被移除。`, { danger: true, okText: '删除' })) return;
      for (const id of MYV.selected) await removeWord(id);
      MYV.selected.clear(); toast(`已删除 ${n} 个词条`, 'ok'); renderRoute();
    });
    $('#mv-export-csv')?.addEventListener('click', exportWordsCSV);
    $('#mv-export-json')?.addEventListener('click', exportWordsJSON);
    const fcsv = $('#mv-file-csv'), fjson = $('#mv-file-json');
    $('#mv-import-csv')?.addEventListener('click', () => fcsv.click());
    $('#mv-import-json')?.addEventListener('click', () => fjson.click());
    fcsv?.addEventListener('change', async () => {
      const f = fcsv.files[0]; if (!f) return;
      const text = await f.text();
      openCsvMapper(text, f.name);
      fcsv.value = '';
    });
    fjson?.addEventListener('change', async () => {
      const f = fjson.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        const arr = Array.isArray(data) ? data : data.words;
        if (!Array.isArray(arr)) throw new Error('JSON 需要是单词数组，或包含 words 数组');
        const valid = arr.filter(x => x && x.word).map(normalizeImportedWord);
        if (!valid.length) throw new Error('没有找到包含 word 字段的词条');
        const res = await importWords(valid, 'skip');
        toast(`导入完成：新增 ${res.added}，更新 ${res.updated}，跳过 ${res.skipped}`, 'ok', 4000);
        renderRoute();
      } catch (e) { toast('JSON 导入失败：' + e.message, 'bad', 5000); }
      fjson.value = '';
    });
    updateBulkButtons();
  }
};

function updateBulkButtons() {
  const n = MYV.selected.size;
  ['#mv-bulk-fav', '#mv-topic', '#mv-bulk-dictate', '#mv-bulk-del'].forEach(s => { const b = $(s); if (b) b.disabled = n === 0; });
  const el = $('#mv-sel-count'); if (el) el.textContent = `已选 ${n} 项`;
}

async function deleteWord(id) {
  const w = wordById(id); if (!w) return;
  if (!await confirmDialog(`删除“${w.word}”及其错题记录？`, { danger: true, okText: '删除' })) return;
  await removeWord(id); toast('已删除', 'ok'); renderRoute();
}

async function removeWord(id) {
  STATE.words = STATE.words.filter(x => x.id !== id);
  await DB.del('words', id);
  const ms = STATE.mistakes.filter(m => m.type === 'word' && m.refId === id);
  for (const m of ms) await DB.del('mistakes', m.id);
  STATE.mistakes = STATE.mistakes.filter(m => !(m.type === 'word' && m.refId === id));
  // 主档删除后，教材来源保留但取消合并状态，避免指向不存在的主档
  try {
    const entries = await DB.all('bookentries');
    for (const e of entries.filter(x => x.masterWordId === id)) {
      e.masterWordId = ''; e.confirmed = false; e.updatedAt = Date.now();
      await DB.put('bookentries', e);
    }
    Object.keys(TB_CACHE).forEach(k => delete TB_CACHE[k]);
  } catch (err) { }
}

function openWordEditor(word) {
  const isNew = !word;
  const w = word || { word: '', phonetic: '', pos: 'v.', meaning: '', definition: '', synonyms: [], antonyms: [], root: '', derivatives: [], collocations: [], examples: [], errors: [], difficulty: '进阶', category: [], tags: [], status: 'new' };
  const host = openModal({
    title: isNew ? '添加单词' : '编辑单词',
    wide: true,
    body: `<div class="form-grid">
      <div class="field"><label>单词 *</label><input class="input en" id="we-word" value="${esc(w.word)}" placeholder="如 essential"></div>
      <div class="field"><label>音标</label><input class="input mono" id="we-phonetic" value="${esc(w.phonetic || '')}" placeholder="/ɪˈsenʃl/"></div>
      <div class="field"><label>词性</label><input class="input" id="we-pos" value="${esc(w.pos || '')}" placeholder="adj. / v. / n."></div>
      <div class="field"><label>难度</label><select class="select" id="we-diff">${DIFFICULTIES.map(d => `<option ${w.difficulty === d ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
      <div class="field full"><label>中文释义 *</label><input class="input" id="we-meaning" value="${esc(w.meaning || '')}" placeholder="必不可少的；本质的"></div>
      <div class="field full"><label>英文释义</label><textarea class="textarea" id="we-definition" style="min-height:56px">${esc(w.definition || '')}</textarea></div>
      <div class="field"><label>同义词（逗号分隔）</label><input class="input" id="we-syn" value="${esc((w.synonyms || []).join(', '))}"></div>
      <div class="field"><label>反义词（逗号分隔）</label><input class="input" id="we-ant" value="${esc((w.antonyms || []).join(', '))}"></div>
      <div class="field full"><label>常见搭配（每行一个）</label><textarea class="textarea" id="we-coll" style="min-height:66px">${esc((w.collocations || []).join('\n'))}</textarea></div>
      <div class="field full"><label>例句（每行：英文 | 中文）</label><textarea class="textarea" id="we-ex" style="min-height:88px" placeholder="Trust is essential to any relationship. | 信任对任何关系都必不可少。">${esc((w.examples || []).map(e => e.en + ' | ' + e.zh).join('\n'))}</textarea></div>
      <div class="field full"><label>常见错误（每行一条）</label><textarea class="textarea" id="we-err" style="min-height:56px">${esc((w.errors || []).join('\n'))}</textarea></div>
      <div class="field full"><label>分类 / 专题</label><div class="chip-row">${allCategories().map(c => `<label class="chip ${(w.category || []).includes(c) ? 'on' : ''}" style="cursor:pointer"><input type="checkbox" data-we-cat="${esc(c)}" ${(w.category || []).includes(c) ? 'checked' : ''} style="display:none">${esc(c)}</label>`).join('')}</div>
        <input class="input" id="we-customcat" placeholder="新增自定义分类，用逗号分隔（例如：我的易错词）" style="margin-top:6px"></div>
      <div class="field full"><label>标签（逗号分隔）</label><input class="input" id="we-tags" value="${esc((w.tags || []).join(', '))}"></div>
    </div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="we-save">${isNew ? '添加' : '保存修改'}</button>`
  });
  const toArr = (s) => s.split(/[,，]/).map(x => x.trim()).filter(Boolean);
  const toLines = (s) => s.split(/\n/).map(x => x.trim()).filter(Boolean);
  $$('[data-we-cat]', host).forEach(cb => cb.addEventListener('change', () => cb.closest('.chip').classList.toggle('on', cb.checked)));
  $('#we-save', host).addEventListener('click', async () => {
    const wordText = $('#we-word', host).value.trim();
    const meaning = $('#we-meaning', host).value.trim();
    if (!wordText) { toast('单词不能为空', 'warn'); return; }
    if (!meaning) { toast('中文释义不能为空', 'warn'); return; }
    const dup = STATE.words.find(x => x.word.toLowerCase() === wordText.toLowerCase() && (!w.id || x.id !== w.id));
    if (dup) { toast(`词库中已有“${wordText}”，请直接编辑该词条`, 'warn', 3500); return; }
    const data = {
      word: wordText, phonetic: $('#we-phonetic', host).value.trim(), pos: $('#we-pos', host).value.trim(),
      meaning, definition: $('#we-definition', host).value.trim(),
      synonyms: toArr($('#we-syn', host).value), antonyms: toArr($('#we-ant', host).value),
      collocations: toLines($('#we-coll', host).value),
      examples: toLines($('#we-ex', host).value).map(line => {
        const [en, ...zh] = line.split(/\s*[|｜]\s*/);
        return { en: en.trim(), zh: zh.join(' ').trim() };
      }).filter(e => e.en),
      errors: toLines($('#we-err', host).value),
      difficulty: $('#we-diff', host).value,
      category: [...new Set([...$$('[data-we-cat]', host).filter(c => c.checked).map(c => c.dataset.weCat), ...toArr($('#we-customcat', host).value)])],
      tags: toArr($('#we-tags', host).value)
    };
    if (isNew) {
      const nw = { id: uid('word'), ...data, status: 'new', favorite: false, note: '', stats: { seen: 0, correct: 0, wrong: 0, streak: 0 }, createdAt: Date.now() };
      STATE.words.push(nw); await DB.put('words', nw);
    } else {
      Object.assign(w, data); await DB.put('words', w);
    }
    closeModal(); toast(isNew ? '单词已添加' : '已保存', 'ok'); renderRoute();
  });
}

/* ---------------- CSV / JSON ---------------- */
const CSV_FIELDS = [
  ['word', '单词 *'], ['phonetic', '音标'], ['partOfSpeech', '词性'], ['meaning', '中文释义 *'],
  ['definition', '英文释义'], ['synonyms', '同义词'], ['collocations', '常见搭配'],
  ['examples', '例句'], ['difficulty', '难度'], ['tags', '标签'], ['category', '分类']
];

function guessField(header) {
  const h = header.toLowerCase().replace(/[\s_-]/g, '');
  if (/^word$|单词|英文/.test(h)) return 'word';
  if (/phonetic|音标|ipa/.test(h)) return 'phonetic';
  if (/partofspeech|^pos$|词性/.test(h)) return 'partOfSpeech';
  if (/meaning|释义|中文/.test(h)) return 'meaning';
  if (/definition|英文释义|英文解释/.test(h)) return 'definition';
  if (/synonym|同义/.test(h)) return 'synonyms';
  if (/collocation|搭配|词组/.test(h)) return 'collocations';
  if (/example|例句/.test(h)) return 'examples';
  if (/difficulty|难度/.test(h)) return 'difficulty';
  if (/tag|标签/.test(h)) return 'tags';
  if (/category|分类/.test(h)) return 'category';
  return '';
}

function openCsvMapper(text, filename) {
  const rows = parseCSV(text);
  if (!rows.length) { toast('CSV 为空', 'bad'); return; }
  const headers = rows[0];
  const body = rows.slice(1);
  const mapping = {};
  headers.forEach((h, i) => { const g = guessField(h); if (g && !Object.values(mapping).includes(g)) mapping[h] = g; });
  const reverse = {}; Object.entries(mapping).forEach(([h, f]) => reverse[f] = h);
  const host = openModal({
    title: 'CSV 导入 · 字段匹配',
    wide: true,
    body: `<div class="row wrap" style="gap:8px;margin-bottom:12px"><span class="badge info">${esc(filename)}</span><span class="badge">${body.length} 行数据</span><span class="badge">${headers.length} 列</span></div>
      <div class="small muted" style="margin-bottom:10px">把 CSV 列对应到系统字段。至少需要“单词”和“中文释义”。</div>
      <div class="grid g2" style="gap:10px">
        ${CSV_FIELDS.map(([f, label]) => `<div class="field"><label>${label}</label><select class="select" data-map="${f}">
          <option value="">— 不导入 —</option>
          ${headers.map(h => `<option value="${esc(h)}" ${reverse[f] === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}
        </select></div>`).join('')}
      </div>
      <div class="hr"></div>
      <div class="section-title">前 3 行预览</div>
      <div class="table-wrap"><table class="table"><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>
        ${body.slice(0, 3).map(r => `<tr>${headers.map((h, i) => `<td class="small">${esc((r[i] || '').slice(0, 42))}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
      <div class="field" style="margin-top:14px"><label>重复单词处理</label><select class="select" id="csv-dup"><option value="skip">跳过重复（保留现有）</option><option value="update">用 CSV 内容更新现有词条</option></select></div>
      <div id="csv-msg" class="small" style="margin-top:8px"></div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="csv-do">导入</button>`
  });
  $('#csv-do', host).addEventListener('click', async () => {
    const map = {}; $$('[data-map]', host).forEach(s => { if (s.value) map[s.dataset.map] = s.value; });
    if (!map.word || !map.meaning) { $('#csv-msg', host).innerHTML = '<span style="color:var(--red)">必须指定“单词”和“中文释义”对应的列。</span>'; return; }
    const idx = {}; Object.entries(map).forEach(([f, h]) => idx[f] = headers.indexOf(h));
    const bad = []; const parsed = [];
    body.forEach((r, ri) => {
      const word = (r[idx.word] || '').trim();
      const meaning = (r[idx.meaning] || '').trim();
      if (!word || !meaning) { bad.push(ri + 2); return; }
      const get = (f) => idx[f] != null ? (r[idx[f]] || '').trim() : '';
      parsed.push(normalizeImportedWord({
        word, meaning,
        phonetic: get('phonetic'), pos: get('partOfSpeech'), definition: get('definition'),
        synonyms: get('synonyms'), collocations: get('collocations'), examples: get('examples'),
        difficulty: get('difficulty'), tags: get('tags'), category: get('category')
      }));
    });
    if (!parsed.length) { $('#csv-msg', host).innerHTML = '<span style="color:var(--red)">没有有效行：单词或中文释义为空。</span>'; return; }
    const res = await importWords(parsed, $('#csv-dup', host).value);
    closeModal();
    toast(`导入完成：新增 ${res.added}，更新 ${res.updated}，重复跳过 ${res.skipped}${bad.length ? `，无效行 ${bad.length}` : ''}`, bad.length ? 'warn' : 'ok', 4500);
    renderRoute();
  });
}

function normalizeImportedWord(x) {
  const split = (v) => Array.isArray(v) ? v : String(v == null ? '' : v).split(/[;|、]/).map(s => s.trim()).filter(Boolean);
  let examples = [];
  if (Array.isArray(x.examples)) examples = x.examples.map(e => typeof e === 'string' ? { en: e, zh: '' } : { en: e.en || '', zh: e.zh || '' });
  else if (x.examples) {
    examples = String(x.examples).split(/\|\||\n/).map(line => {
      const parts = line.split(/\s+::\s+|\s+[|｜]\s+/);
      return { en: (parts[0] || '').trim(), zh: (parts.slice(1).join(' ') || '').trim() };
    }).filter(e => e.en);
  }
  return {
    word: String(x.word || '').trim(),
    phonetic: x.phonetic || '',
    pos: x.pos || x.partOfSpeech || '',
    meaning: x.meaning || '',
    definition: x.definition || '',
    synonyms: split(x.synonyms), antonyms: split(x.antonyms),
    collocations: split(x.collocations), examples,
    errors: split(x.errors).filter(Boolean),
    root: x.root || '', derivatives: split(x.derivatives),
    difficulty: DIFFICULTIES.includes(x.difficulty) ? x.difficulty : '进阶',
    category: split(x.category), tags: split(x.tags),
    status: ['new', 'learning', 'shaky', 'basic', 'mastered'].includes(x.status) ? x.status : 'new',
    favorite: !!x.favorite, note: String(x.note || '').slice(0, 4000)
  };
}

async function importWords(list, dupMode = 'skip') {
  let added = 0, updated = 0, skipped = 0;
  for (const raw of list) {
    if (!raw.word || !raw.meaning) { skipped++; continue; }
    const existing = STATE.words.find(w => w.word.toLowerCase() === raw.word.toLowerCase());
    if (existing) {
      if (dupMode === 'skip') { skipped++; continue; }
      Object.assign(existing, raw, { id: existing.id, stats: existing.stats || { seen: 0, correct: 0, wrong: 0, streak: 0 } });
      await DB.put('words', existing); updated++;
    } else {
      const nw = { id: uid('word'), ...raw, stats: { seen: 0, correct: 0, wrong: 0, streak: 0 }, createdAt: Date.now() };
      STATE.words.push(nw); await DB.put('words', nw); added++;
    }
  }
  return { added, updated, skipped };
}

function exportWordsCSV() {
  const header = ['word', 'phonetic', 'partOfSpeech', 'meaning', 'definition', 'synonyms', 'collocations', 'examples', 'difficulty', 'tags', 'category', 'status'];
  const rows = [header, ...STATE.words.map(w => [
    w.word, w.phonetic || '', w.pos || '', w.meaning || '', w.definition || '',
    (w.synonyms || []).join(' | '), (w.collocations || []).join(' | '),
    (w.examples || []).map(e => `${e.en} :: ${e.zh}`).join(' || '),
    w.difficulty || '', (w.tags || []).join(' | '), (w.category || []).join(' | '), STATUS_LABEL[w.status] || '未学习'
  ])];
  downloadFile(`vocabulary-${todayKey()}.csv`, '\uFEFF' + toCSV(rows), 'text/csv;charset=utf-8');
  toast(`已导出 ${STATE.words.length} 个词条`, 'ok');
}

function exportWordsJSON() {
  const payload = { exportedAt: new Date().toISOString(), count: STATE.words.length, words: STATE.words };
  downloadFile(`vocabulary-${todayKey()}.json`, JSON.stringify(payload, null, 2), 'application/json');
  toast('已导出 JSON', 'ok');
}

/* ---------------- 批量添加 / 个人专题 ---------------- */
function openBulkAdd() {
  const host = openModal({
    title: '批量添加单词',
    wide: true,
    body: `<div class="field"><label>每行一个词条</label>
      <textarea class="textarea" id="ba-text" style="min-height:180px;font-family:var(--mono);font-size:12.5px" placeholder="格式：单词 | 中文释义 | 词性 | 音标（后两项可省略）
example | 例子；实例 | n. | /ɪɡˈzɑːmpl/
significant | 重要的；显著的 | adj."></textarea>
      <div class="hint">用竖线 | 或制表符分隔。重复单词默认跳过；缺少单词或释义的行会被忽略。</div></div>
      <div id="ba-msg" class="small" style="margin-top:8px"></div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="ba-do">导入</button>`
  });
  $('#ba-do', host).addEventListener('click', async () => {
    const lines = $('#ba-text', host).value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const list = [];
    lines.forEach(line => {
      const parts = line.split(/\s*[|｜\t]\s*/);
      if (parts.length < 2 || !parts[0] || !parts[1]) return;
      list.push(normalizeImportedWord({ word: parts[0], meaning: parts[1], pos: parts[2] || '', phonetic: parts[3] || '' }));
    });
    if (!list.length) { $('#ba-msg', host).innerHTML = '<span style="color:var(--red)">没有有效行：至少需要“单词 | 中文释义”。</span>'; return; }
    const res = await importWords(list, 'skip');
    closeModal();
    toast(`批量添加完成：新增 ${res.added}，跳过重复 ${res.skipped}`, 'ok', 3500);
    renderRoute();
  });
}

function createTopicFromSelection() {
  const ids = [...MYV.selected];
  if (!ids.length) { toast('先勾选要加入专题的词条', 'warn'); return; }
  const host = openModal({
    title: '创建个人专题',
    body: `<div class="field"><label>专题名称</label><input class="input" id="tp-name" placeholder="例如：写作高频词、易混动词、雅思小作文" maxlength="24"></div>
      <div class="hint" style="margin-top:8px">将把选中的 ${ids.length} 个词条加入该专题。专题会出现在分类筛选中，可随时继续添加词条。</div>`,
    footer: `<button class="btn" data-modal-close>取消</button><button class="btn primary" id="tp-create">创建</button>`
  });
  const input = $('#tp-name', host); input.focus();
  const create = async () => {
    const name = input.value.trim();
    if (!name) { toast('请输入专题名称', 'warn'); return; }
    const cat = name.startsWith('专题：') ? name : '专题：' + name;
    for (const id of ids) {
      const w = wordById(id); if (!w) continue;
      w.category = Array.from(new Set([...(w.category || []), cat]));
      await DB.put('words', w);
    }
    MYV.selected.clear(); MYV.cat = cat; MYV.page = 1;
    closeModal(); toast(`已创建“${cat}”，包含 ${ids.length} 个词条`, 'ok', 3500); renderRoute();
  };
  $('#tp-create', host).addEventListener('click', create);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') create(); });
}
