/* ============================================================
   综合练习：闪卡 / 选择 / 拼写 / 辨析 / 搭配 / 介词 / 挖空 / 听力 / 模拟
   ============================================================ */
const EX_MODES = [
  { key: 'flash', name: '单词闪卡', desc: '先回想，再翻面自评', icon: 'layers' },
  { key: 'reverse', name: '中文反向闪卡', desc: '看中文，回想英语', icon: 'flip' },
  { key: 'meaning', name: '词义选择题', desc: '四选一，干扰项来自同词库', icon: 'check' },
  { key: 'spelling', name: '拼写挑战', desc: '听发音 + 中文提示', icon: 'edit' },
  { key: 'synonym', name: '同义词辨析', desc: '来自辨析组的语境题', icon: 'layers' },
  { key: 'collocation', name: '词组搭配', desc: '中文 → 选择正确搭配', icon: 'link' },
  { key: 'prep', name: '介词专项', desc: '补全固定搭配中的介词', icon: 'target' },
  { key: 'cloze', name: '例句挖空', desc: '在完整语境中填词', icon: 'quote' },
  { key: 'listening', name: '听力练习', desc: '听句子，写整句', icon: 'headphones' },
  { key: 'mock', name: '综合模拟', desc: '多题型混合，检验迁移', icon: 'graduation' }
];

let EX = null;

VIEWS.exercises = {
  title: '综合练习',
  render(params) {
    if (params && params.mode && !EX) {
      const m = EX_MODES.find(x => x.key === params.mode);
      if (m) setTimeout(() => startExercise(m.key, params.mode === 'synonym' ? 7 : 10), 0);
    }
    if (EX) return EX.stage === 'result' ? renderExResult() : renderExQuestion();
    return renderExSetup();
  },
  mount(params) {
    if (EX) { if (EX.stage === 'result') { mountExResult(); } else { mountExQuestion(); } return; }
    $$('[data-ex-mode]').forEach(b => b.addEventListener('click', () => startExercise(b.dataset.exMode, +(($('#ex-count') || {}).value || 10))));
    $('#ex-random')?.addEventListener('click', () => {
      const m = EX_MODES[Math.floor(Math.random() * (EX_MODES.length - 1))];
      startExercise(m.key, 10);
    });
  }
};

function renderExSetup() {
  return `
  ${pageHead('综合练习', '十种题型覆盖识别、回忆、拼写、搭配与语境。每轮结束会给出错题和复习建议。', `<button class="btn" id="ex-random">${icon('sparkles')} 随机来一组</button>`)}
  <div class="row wrap" style="justify-content:space-between;margin-bottom:12px">
    <div class="small muted">每轮题量</div>
    <select class="select" id="ex-count" style="width:auto">${[5, 10, 15, 20].map(n => `<option ${n === 10 ? 'selected' : ''}>${n}</option>`).join('')}</select>
  </div>
  <div class="grid g3">
    ${EX_MODES.map(m => `<button class="card card-hover" data-ex-mode="${m.key}" style="text-align:left;padding:16px;background:var(--surface)">
      <div class="row" style="gap:9px;margin-bottom:7px"><span class="today-ico" style="width:30px;height:30px;flex:0 0 30px">${icon(m.icon)}</span><b style="font-size:14px">${m.name}</b></div>
      <div class="small muted" style="line-height:1.5">${m.desc}</div>
      <div class="row" style="margin-top:12px;color:var(--accent-text);font-size:12px">开始练习 ${icon('arrowRight')}</div>
    </button>`).join('')}
  </div>
  <div class="card pad" style="margin-top:16px">
    <div class="row wrap" style="gap:10px"><span class="badge warn">说明</span><span class="small muted">闪卡采用自评，不计入拼写正确率；其余题型自动判分。所有错题都会进入间隔复习。</span></div>
  </div>`;
}

function startExercise(mode, count) {
  const items = buildExItems(mode, count);
  if (!items.length) { toast('题目不足，请先补充词库或词组。', 'warn'); return; }
  EX = { mode, items, idx: 0, score: 0, stage: 'run', results: [], checked: false, given: '', selected: null, startedAt: Date.now(), flipped: false };
  renderRoute();
}

function exChoiceOptions(correct, pool, n = 3) {
  const out = [correct]; const seen = new Set([String(correct).trim().toLowerCase()]);
  for (const v of shuffle(pool)) {
    const k = String(v == null ? '' : v).trim();
    if (!k || seen.has(k.toLowerCase())) continue;
    seen.add(k.toLowerCase()); out.push(v);
    if (out.length >= n + 1) break;
  }
  return shuffle(out);
}

function buildExItems(mode, count) {
  const words = shuffle(visibleWords());
  if (mode === 'synonym') {
    /* 辨析也遵循认知词开关：默认排除含认知词的组，开启后恢复全部 */
    const cog = new Set((STATE.words || []).filter(w => w.vocabularyLayer === 'cognitive')
      .map(w => String(w.word || '').toLowerCase().replace(/[^a-z]/g, '')));
    const groups = SETTINGS.includeCognitive ? STATE.groups
      : STATE.groups.filter(g => !(g.members || []).some(m => cog.has(String(m.word || '').toLowerCase().replace(/[^a-z]/g, ''))));
    const pool = shuffle(groups.flatMap(g => (g.exercises || []).map((ex, i) => ({ g, ex, i }))));
    return pool.slice(0, count).map(({ g, ex, i }) => {
      if (ex.type === 'swap') {
        return {
          render: 'choice', kind: 'synonym', refId: g.id, answer: ex.answer ? '可以互换' : '不能互换',
          prompt: `在下面这句话中，${ex.a} 与 ${ex.b} 能否互换？`, promptSub: ex.sentence,
          options: ['可以互换', '不能互换'], explanation: ex.explanation, word: ex.a,
          srsPrompt: ex.sentence
        };
      }
      return {
        render: 'choice', kind: 'synonym', refId: g.id, answer: ex.options[ex.answer],
        prompt: ex.sentence, promptSub: ex.zh, options: ex.options, explanation: ex.explanation,
        srsPrompt: ex.sentence, word: g.title.split(' / ')[0]
      };
    });
  }
  if (mode === 'collocation') {
    return shuffle(STATE.phrases).slice(0, count).map(p => ({
      render: 'choice', kind: 'phrase', refId: p.id, answer: p.phrase, prompt: p.zh,
      promptSub: '选择最准确的英语搭配',
      options: exChoiceOptions(p.phrase, STATE.phrases.filter(x => x.id !== p.id).map(x => x.phrase), 3),
      explanation: `${p.phrase}：${p.structure || ''}；${p.errors || ''}`, srsPrompt: p.zh
    })).filter(x => x.options.length >= 2);
  }
  if (mode === 'prep') {
    // 只保留真实存在的单个英语介词；排除“无”“无介词”“from / to”与“为不定式”等说明性取值
    const pool = STATE.phrases.map(p => {
      const prep = String(p.prep || '').replace(/\s*为(?:介词|不定式)$/, '').trim();
      return { p, prep };
    }).filter(({ p, prep }) => {
      if (!/^[a-z]+$/i.test(prep)) return false;
      return new RegExp('\\b' + prep + '\\b', 'i').test(p.phrase);
    });
    return shuffle(pool).slice(0, count).map(({ p, prep }) => ({
      render: 'input', kind: 'phrase', refId: p.id, answer: prep, questionType: 'word',
      prompt: p.phrase.replace(new RegExp('\\b' + prep + '\\b', 'i'), '_____'), promptSub: `${p.zh} · 填入介词`,
      explanation: p.errors, srsPrompt: p.phrase, label: '介词'
    }));
  }
  if (mode === 'cloze') {
    return words.filter(w => (w.examples || []).length).slice(0, count).map(w => {
      const ex = w.examples[0];
      const stem = w.word.length > 5 ? w.word.slice(0, w.word.length - 2) : w.word;
      const m = ex.en.match(new RegExp(stem + '[a-z]*', 'i'));
      const ans = m ? m[0] : w.word;
      return {
        render: 'input', kind: 'word', refId: w.id, answer: ans, questionType: 'word',
        prompt: ex.en.replace(ans, '_____'), promptSub: ex.zh, explanation: `${w.meaning} · ${w.word}`,
        srsPrompt: ex.en, label: '单词', speak: null, word: w.word
      };
    });
  }
  if (mode === 'listening') {
    return shuffle(STATE.words.flatMap(w => (w.examples || []).slice(0, 1).map(ex => ({ w, ex })))).slice(0, count).map(({ w, ex }) => ({
      render: 'input', kind: 'word', refId: w.id, answer: ex.en, questionType: 'sentence',
      prompt: '点击播放，写下你听到的完整句子', promptSub: '标点差异不扣分，漏词会计入错误',
      explanation: ex.zh, srsPrompt: ex.en, listen: ex.en, label: '整句', word: w.word, large: true
    }));
  }
  if (mode === 'meaning') {
    return words.slice(0, count).map(w => ({
      render: 'choice', kind: 'word', refId: w.id, answer: w.meaning, prompt: w.word, promptSub: w.pos,
      options: exChoiceOptions(w.meaning, STATE.words.filter(x => x.id !== w.id).map(x => x.meaning), 3),
      explanation: `${w.word} ${w.phonetic || ''} · ${w.definition || ''}`, srsPrompt: w.word, speak: w.word, word: w.word
    })).filter(x => x.options.length >= 2);
  }
  if (mode === 'spelling') {
    return words.slice(0, count).map(w => ({
      render: 'input', kind: 'word', refId: w.id, answer: w.word, questionType: 'word',
      prompt: w.meaning, promptSub: `${w.pos || ''} · 听发音并拼写`, speak: w.word, explanation: w.definition,
      srsPrompt: w.meaning, label: '拼写', word: w.word, hintText: w.word.slice(0, 1) + '…'
    }));
  }
  if (mode === 'flash') {
    return words.slice(0, count).map(w => ({
      render: 'flip', kind: 'word', refId: w.id, answer: w.word, questionType: 'word',
      front: w.word, frontSub: w.phonetic, back: w.meaning, backSub: w.definition, srsPrompt: w.word, speak: w.word
    }));
  }
  if (mode === 'reverse') {
    return words.slice(0, count).map(w => ({
      render: 'flip', kind: 'word', refId: w.id, answer: w.word, questionType: 'word',
      front: w.meaning, frontSub: '看到中文，先回想英语', back: w.word, backSub: w.phonetic, srsPrompt: w.meaning, speak: w.word
    }));
  }
  // mock
  const mixed = [];
  const pools = [buildExItems('meaning', 4), buildExItems('spelling', 3), buildExItems('prep', 2), buildExItems('cloze', 2), buildExItems('synonym', 2)];
  pools.forEach(p => mixed.push(...p));
  return shuffle(mixed).slice(0, count);
}

function currentEx() { return EX && EX.items[EX.idx]; }

function renderExQuestion() {
  const it = currentEx();
  if (!it) { EX.stage = 'result'; return renderExResult(); }
  const modeName = (EX_MODES.find(m => m.key === EX.mode) || {}).name || '综合练习';
  return `
  ${pageHead(modeName, `第 ${EX.idx + 1} / ${EX.items.length} 题 · 已答对 ${EX.score} 题`, `<button class="btn ghost" id="ex-exit">${icon('x')} 结束</button>`)}
  <div style="max-width:760px;margin:0 auto">
    <div class="progress" style="margin-bottom:14px"><i style="width:${(EX.idx / EX.items.length) * 100}%"></i></div>
    <div class="card pad">
      <div class="qmeta"><span class="badge info">${it.label || (it.render === 'flip' ? '自评' : it.render === 'choice' ? '选择' : '输入')}</span><span>${it.kind === 'synonym' ? '语境辨析' : it.kind === 'phrase' ? '固定搭配' : '词汇'}</span></div>
      ${it.render === 'flip' ? renderFlipQuestion(it) : it.render === 'choice' ? renderChoiceQuestion(it) : renderInputQuestion(it)}
    </div>
    <div class="row" style="justify-content:space-between;margin-top:10px">
      <button class="btn sm ghost" id="ex-prev" ${EX.idx === 0 ? 'disabled' : ''}>${icon('chevronLeft')} 上一题</button>
      <button class="btn sm ghost" id="ex-skip">跳过</button>
    </div>
  </div>`;
}

function renderFlipQuestion(it) {
  return `<div class="prompt-box" style="min-height:220px" id="flip-box">
      <div class="prompt-sub">${esc(it.frontSub || '')}</div>
      <div class="${EX.flipped ? 'prompt-zh' : 'prompt-en'}" style="font-family:var(--font-en)">${esc(EX.flipped ? it.back : it.front)}</div>
      ${EX.flipped && it.backSub ? `<div class="small muted" style="max-width:520px;font-family:var(--font-en)">${esc(it.backSub)}</div>` : ''}
      ${EX.flipped && it.speak ? speakBtn(it.speak, { times: 1 }) : ''}
    </div>
    ${!EX.flipped ? `<div class="center" style="margin-top:14px"><button class="btn primary lg" id="flip-show">${icon('eye')} 显示答案 <span class="kbd" style="margin-left:4px">Space</span></button><div class="hint" style="margin-top:6px">先在心里回忆，再看答案。</div></div>`
      : `<div class="row" style="margin-top:14px;gap:8px"><button class="btn lg" id="flip-no" style="flex:1;color:var(--red)">${icon('x')} 没想起来</button><button class="btn primary lg" id="flip-yes" style="flex:1">${icon('check')} 想起来了</button></div>`}`;
}

function renderChoiceQuestion(it) {
  const answered = EX.checked;
  const correct = EX.selected != null && it.options[EX.selected] === it.answer;
  return `<div class="prompt-box" style="min-height:140px;align-items:stretch;text-align:left;padding:20px">
      <div class="${it.kind === 'synonym' ? 'en' : 'prompt-en'}" style="font-size:${it.kind === 'synonym' ? '17px' : '30px'};line-height:1.6">${esc(it.prompt)}</div>
      ${it.promptSub ? `<div class="small muted" style="margin-top:4px">${esc(it.promptSub)}</div>` : ''}
      ${it.speak ? `<div style="margin-top:8px">${speakBtn(it.speak, { times: 1 })}</div>` : ''}
    </div>
    <div class="option-list" style="margin-top:14px">
      ${it.options.map((opt, i) => {
        const isAns = opt === it.answer;
        const cls = answered ? (isAns ? 'correct' : (EX.selected === i ? 'wrong' : 'dim')) : (EX.selected === i ? 'selected' : '');
        return `<button class="option ${cls}" data-ex-opt="${i}" ${answered ? 'disabled' : ''}><span class="key">${String.fromCharCode(65 + i)}</span><span>${esc(opt)}</span></button>`;
      }).join('')}
    </div>
    ${answered ? `<div class="explain" style="margin-top:12px"><b>${correct ? '正确。' : '答案是 ' + esc(it.answer) + '。'}</b> ${esc(it.explanation || '')}</div>
      <div class="row" style="margin-top:12px"><span class="spacer"></span><button class="btn primary" id="ex-next">${EX.idx >= EX.items.length - 1 ? '查看结果' : '下一题'} ${icon('arrowRight')}</button></div>` : ''}`;
}

function renderInputQuestion(it) {
  return `<div class="prompt-box" style="min-height:160px;align-items:stretch;text-align:left">
      <div class="en" style="font-size:${it.large ? '16px' : '24px'};line-height:1.65;font-weight:${it.large ? 500 : 650}">${esc(it.prompt)}</div>
      ${it.promptSub ? `<div class="small muted" style="margin-top:6px">${esc(it.promptSub)}</div>` : ''}
      ${it.listen ? `<button class="btn primary" id="ex-play" style="margin-top:10px;align-self:flex-start">${icon('volume')} 播放句子</button>` : it.speak ? `<div style="margin-top:8px">${speakBtn(it.speak, { times: 1 })}</div>` : ''}
    </div>
    <div class="answer-line" style="margin-top:14px">
      <input class="answer-input" id="ex-input" placeholder="输入答案…" autocomplete="off" spellcheck="false" ${EX.checked ? 'disabled' : ''} value="${esc(EX.given || '')}">
      <button class="btn primary" id="ex-check" style="height:52px;min-width:82px" ${EX.checked ? 'disabled' : ''}>检查</button>
    </div>
    <div class="row" style="margin-top:8px"><button class="btn sm ghost" id="ex-hint">${icon('sparkles')} 提示</button>${it.questionType !== 'sentence' ? `<button class="btn sm ghost" id="ex-hear">${icon('volume')} 听发音</button>` : ''}</div>
    ${EX.checked ? `<div class="feedback ${EX.lastOk ? 'ok' : 'bad'}" style="margin-top:12px">
      <div class="row"><b style="flex:1">${EX.lastOk ? '正确' : '答案：' + esc(it.answer)}</b><span class="badge ${EX.lastOk ? 'ok' : 'bad'}">${EX.lastOk ? '回答正确' : '已加入错题'}</span></div>
      <div class="diff" style="margin-top:6px">${GRADING.diffHtml(it.answer, EX.given)}</div>
      ${EX.lastNotes ? `<div class="small" style="margin-top:5px">${esc(EX.lastNotes)}</div>` : ''}
      <div class="small muted" style="margin-top:4px">${esc(it.explanation || '')}</div>
      <div class="row" style="margin-top:11px"><span class="spacer"></span><button class="btn primary" id="ex-next">${EX.idx >= EX.items.length - 1 ? '查看结果' : '下一题'} ${icon('arrowRight')}</button></div>
    </div>` : ''}`;
}

function mountExQuestion() {
  if (!EX || EX.stage !== 'run') return;
  const it = currentEx();
  if (!it) return;
  const input = $('#ex-input');
  if (input && !EX.checked) {
    input.focus();
    input.addEventListener('input', () => { EX.given = input.value; });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); checkEx(); } });
  }
  if (it.listen) {
    const play = () => Speech.speak(it.listen);
    $('#ex-play')?.addEventListener('click', play);
    setTimeout(play, 300);
  }
  $('#ex-hear')?.addEventListener('click', () => Speech.playWord(it.speak || it.answer, { times: 1 }));
  $('#flip-show')?.addEventListener('click', () => { EX.flipped = true; renderRoute(); });
  $$('[data-ex-opt]').forEach(b => b.addEventListener('click', () => answerChoice(+b.dataset.exOpt)));
  $('#ex-check')?.addEventListener('click', checkEx);
  $('#ex-next')?.addEventListener('click', nextEx);
  $('#ex-prev')?.addEventListener('click', () => { if (EX.idx > 0) { EX.idx--; resetExAnswer(); renderRoute(); } });
  $('#ex-skip')?.addEventListener('click', () => { nextEx(true); });
  $('#ex-exit')?.addEventListener('click', async () => { if (await confirmDialog('结束本轮练习？已作答的题目会保留。', { okText: '结束' })) finishEx(); });
  $('#flip-yes')?.addEventListener('click', () => flipSelfRate(true));
  $('#flip-no')?.addEventListener('click', () => flipSelfRate(false));
  $('#ex-hint')?.addEventListener('click', () => {
    const hint = it.questionType === 'sentence' ? it.answer.split(/\s+/).slice(0, 3).join(' ') + ' …' : (it.hintText || it.answer.slice(0, 1) + '…');
    toast('提示：' + hint, 'info', 4000);
  });
}

function resetExAnswer() { EX.checked = false; EX.given = ''; EX.selected = null; EX.flipped = false; EX.lastOk = null; }

async function answerChoice(i) {
  if (EX.checked) return;
  const it = currentEx(); EX.selected = i; EX.checked = true;
  const ok = it.options[i] === it.answer; EX.lastOk = ok; if (ok) EX.score++;
  EX.results.push({ ok, item: it, given: it.options[i] });
  await SRS.recordResult({ type: it.kind, refId: it.refId, prompt: it.srsPrompt || it.prompt, answer: it.answer }, ok, { given: it.options[i], source: 'exercise' });
  renderRoute();
}

async function checkEx() {
  if (!EX || EX.checked) return;
  const it = currentEx(); const input = $('#ex-input');
  const g = (input ? input.value : EX.given || '').trim();
  if (!g) { toast('先写下答案', 'warn'); return; }
  EX.given = g;
  const r = GRADING.grade({ type: it.questionType, answer: it.answer }, g);
  EX.checked = true; EX.lastOk = r.status === 'correct' || r.status === 'variant';
  EX.lastNotes = r.notes.join('；');
  if (EX.lastOk) EX.score++;
  EX.results.push({ ok: EX.lastOk, item: it, given: g });
  await SRS.recordResult({ type: it.kind, refId: it.refId, prompt: it.srsPrompt || it.prompt, answer: it.answer }, EX.lastOk, { given: g, source: 'exercise' });
  renderRoute();
}

async function flipSelfRate(known) {
  const it = currentEx();
  EX.checked = true; EX.lastOk = known; if (known) EX.score++;
  EX.results.push({ ok: known, item: it, given: known ? '自评：想起来了' : '自评：没想起来' });
  await SRS.recordResult({ type: 'word', refId: it.refId, prompt: it.srsPrompt, answer: it.answer }, known, { given: known ? '自评认识' : '自评不认识', source: 'flashcard', forceTrack: !known });
  nextEx();
}

function nextEx(skip = false) {
  if (!EX) return;
  if (skip) EX.results.push({ ok: false, item: currentEx(), given: '跳过' });
  EX.idx++;
  resetExAnswer();
  if (EX.idx >= EX.items.length) finishEx();
  else renderRoute();
}

async function finishEx() {
  const total = EX.items.length;
  await logSession({ kind: 'exercise', count: EX.results.length, correct: EX.score, duration: Math.round((Date.now() - EX.startedAt) / 1000), ref: EX.mode });
  EX.stage = 'result';
  renderRoute();
}

function mountExResult() {
  const mode = EX.mode; const total = EX.items.length;
  $('#ex-again')?.addEventListener('click', () => { EX = null; startExercise(mode, Math.max(5, total)); });
  $('#ex-choose')?.addEventListener('click', () => { EX = null; renderRoute(); });
}

function renderExResult() {
  const total = EX.items.length;
  const rate = EX.results.length ? EX.score / EX.results.length : 0;
  const wrong = EX.results.filter(r => !r.ok);
  const due = SRS.due();
  return `
  ${pageHead('练习结果', `${(EX_MODES.find(m => m.key === EX.mode) || {}).name || '综合练习'} · 共 ${EX.results.length} 题`, `<button class="btn" id="ex-again">${icon('refresh')} 再练一组</button><button class="btn" id="ex-choose">选择其他题型</button>`)}
  <div style="max-width:820px;margin:0 auto">
    <div class="card pad" style="margin-bottom:16px">
      <div class="row wrap" style="gap:24px">
        <div class="ring" style="--v:${Math.round(rate * 100)};width:104px;height:104px;flex-basis:104px"><span style="font-size:22px">${Math.round(rate * 100)}%</span></div>
        <div style="flex:1;min-width:220px">
          <h2>${rate >= .9 ? '掌握得很扎实。' : rate >= .7 ? '整体不错，错题需要再过一遍。' : '建议先回到词条页补基础。'}</h2>
          <p class="small muted">答对 ${EX.score} / ${EX.results.length} 题。错题和跳过题已进入复习队列${due.length ? `，当前有 ${due.length} 个到期项` : ''}。</p>
          <div class="btn-row"><button class="btn primary" data-nav="#/review">复习错题</button><button class="btn" data-nav="#/analytics">查看统计</button></div>
        </div>
      </div>
    </div>
    ${wrong.length ? `<div class="card"><div class="card-h"><h3>错误答案</h3><span class="small muted">${wrong.length} 题</span></div><div class="card-b stack" style="gap:8px">
      ${wrong.map(r => `<div class="result-row bad"><div class="result-mark">×</div><div style="flex:1;min-width:0">
        <div class="small"><b class="en">${esc(r.item.answer)}</b> <span class="muted">· 你的答案：</span><span class="en">${esc(r.given || '（空）')}</span></div>
        <div class="tiny muted" style="margin-top:2px">${esc((r.item.prompt || '').slice(0, 90))}</div>
      </div><a class="btn sm ghost" href="#/review">复习</a></div>`).join('')}
    </div></div>` : `<div class="card pad center"><h3>没有错误</h3><p class="small muted">可以增加题量或尝试“综合模拟”。</p></div>`}
  </div>`;
}
