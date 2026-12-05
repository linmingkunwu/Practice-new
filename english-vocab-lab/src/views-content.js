/* ============================================================
   内容页面：近义词辨析 / 词组搭配 / 例句学习
   ============================================================ */

const GROUP_QUIZ = {}; // groupId -> {answers:{}, submitted:false}

VIEWS.synonyms = {
  title: '词汇辨析',
  render() {
    return `
    ${pageHead('词汇辨析', '不背一串中文近义词，而是判断语义边界：强调什么、强到什么程度、在什么语境下才成立。', `
      <button class="btn" data-nav="#/exercises?mode=synonym">${icon('target')} 综合辨析练习</button>`)}
    <div class="card pad" style="margin-bottom:16px;background:linear-gradient(135deg,var(--accent-soft),var(--surface))">
      <div class="row" style="gap:12px;align-items:flex-start">
        <div class="today-ico purple" style="width:36px;height:36px;flex:0 0 36px">${icon('layers')}</div>
        <div>
          <h3 style="margin-bottom:3px">辨析三步法</h3>
          <div class="small muted" style="line-height:1.7"><b>① 看强度</b>：只是一般重要，还是决定成败？　<b>② 看对象</b>：修饰数据、责任、生命，还是方法？　<b>③ 看搭配</b>：be essential <i>to</i>、have an effect <i>on</i>——介词常常决定答案。</div>
        </div>
      </div>
    </div>
    <div class="grid g2">
      ${STATE.groups.map(g => `<article class="card card-hover" style="overflow:hidden">
        <div class="card-b">
          <div class="row" style="align-items:flex-start;gap:8px">
            <div style="flex:1"><h2 class="en" style="font-size:16px;line-height:1.45">${esc(g.title)}</h2></div>
            <span class="badge purple">${(g.exercises || []).length} 题</span>
          </div>
          <p class="small muted" style="margin-top:8px;line-height:1.65">${esc(g.core || '')}</p>
          <div class="chip-row" style="margin-top:12px">${(g.members || []).map(m => `<span class="chip static">${esc(m.word)}</span>`).join('')}</div>
          <div class="row" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border)">
            <a href="#/synonyms/${g.id}" class="small" style="flex:1">对照表 + 语境训练 ${icon('arrowRight')}</a>
            <button class="btn sm soft" data-nav="#/synonyms/${g.id}">进入</button>
          </div>
        </div>
      </article>`).join('')}
    </div>
    ${STATE.groups.length < 5 ? `<div class="card pad" style="margin-top:16px"><div class="row"><span class="badge warn">提示</span><span class="small muted">预置辨析组不足 5 组时，可通过 JSON 导入补充。</span></div></div>` : ''}`;
  }
};

VIEWS.synonymGroup = {
  title: '辨析详情',
  render(params) {
    const g = groupById(params.id);
    if (!g) return pageHead('找不到该辨析组') + emptyState('辨析组不存在', '可能已被删除。', `<button class="btn" data-nav="#/synonyms">返回辨析</button>`);
    const q = GROUP_QUIZ[g.id] || (GROUP_QUIZ[g.id] = { answers: {}, submitted: false });
    const rows = [
      ['核心含义', 'core'], ['语义侧重点', 'focus'], ['强调程度', 'degree'], ['正式程度', 'formality'],
      ['使用语境', 'context'], ['感情色彩', 'emotion'], ['常见搭配', 'collocations'], ['例句', 'example'], ['能否互换', 'swap']
    ];
    const score = q.submitted ? (g.exercises || []).filter((ex, i) => isGroupAnswerCorrect(ex, q.answers[i])).length : 0;
    return `
    <div class="row" style="margin-bottom:12px"><a href="#/synonyms" class="small row back-link" style="gap:4px">${icon('chevronLeft')} 返回辨析列表</a></div>
    <div class="group-hero" style="margin-bottom:16px">
      <div class="row wrap" style="justify-content:space-between;gap:12px">
        <div style="flex:1;min-width:240px">
          <div class="badge purple" style="margin-bottom:8px">近义词辨析</div>
          <h1 class="en" style="font-size:24px;line-height:1.3">${esc(g.title)}</h1>
          <p style="margin-top:9px;margin-bottom:0;color:var(--text-2);max-width:720px">${esc(g.core || '')}</p>
        </div>
        ${speakBtn((g.members || []).map(m => m.word).join(', '), { times: 1, title: '依次播放这组词' })}
      </div>
      ${g.note ? `<div class="explain" style="margin-top:14px;background:color-mix(in srgb,var(--surface) 70%,transparent)">${esc(g.note)}</div>` : ''}
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="card-h"><h3>对照表</h3><span class="small muted">横向比较，而非逐词背诵</span></div>
      <div class="table-wrap" style="border:0">
        <table class="table compare-table">
          <thead><tr><th style="min-width:92px">维度</th>${g.members.map(m => `<th><span class="en" style="font-size:13px">${esc(m.word)}</span><br><button class="btn ghost sm" data-speak="${esc(m.word)}" data-lang="us" style="height:22px;padding:0 4px">${icon('volume')}</button></th>`).join('')}</tr></thead>
          <tbody>
            ${rows.map(([label, key]) => `<tr><td class="muted small">${label}</td>${g.members.map(m => `<td class="small" style="min-width:150px">${key === 'example' ? `<span class="en">${esc(m.example)}</span><div class="tiny muted" style="margin-top:3px">${esc(m.exampleZh)}</div>` : esc(m[key] || '—')}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card" style="margin-bottom:16px">
      <div class="card-h"><h3>逐词卡片</h3><span class="small muted">${g.members.length} 个词</span></div>
      <div class="card-b grid g3">
        ${g.members.map(m => `<div class="card" style="box-shadow:none;background:var(--surface-2)">
          <div class="card-b">
            <div class="row"><b class="en" style="font-size:18px;flex:1">${esc(m.word)}</b>${speakBtn(m.word)}</div>
            <div class="small" style="margin-top:5px;font-weight:600">${esc(m.core)}</div>
            <div class="tiny muted" style="margin-top:3px">${esc(m.focus)}</div>
            <div class="hr" style="margin:9px 0"></div>
            <div class="tiny" style="line-height:1.8"><b>程度</b> ${esc(m.degree)} · <b>语体</b> ${esc(m.formality)}<br><b>搭配</b> ${esc(m.collocations)}</div>
            <div class="tiny" style="margin-top:7px;padding-top:7px;border-top:1px dashed var(--border);color:var(--text-2)"><b>互换</b>：${esc(m.swap)}</div>
          </div>
        </div>`).join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-h"><h3>语境训练</h3>${q.submitted ? `<span class="badge ${score === g.exercises.length ? 'ok' : 'warn'}">得分 ${score} / ${g.exercises.length}</span>` : `<span class="small muted">共 ${g.exercises.length} 题</span>`}</div>
      <div class="card-b">
        ${q.submitted ? `<div class="feedback ${score === g.exercises.length ? 'ok' : 'warn'}" style="margin-bottom:14px">
          <div class="row"><b style="flex:1">${score === g.exercises.length ? '全部正确，边界掌握得很清楚。' : `答对 ${score} 题，重点看下面的解析。`}</b><button class="btn sm" id="gq-retry">${icon('refresh')} 再做一次</button></div>
          <div class="tiny" style="margin-top:4px">错题已按“辨析”类型加入复习队列。</div>
        </div>` : ''}
        <div class="stack" style="gap:18px">
          ${g.exercises.map((ex, i) => renderGroupExercise(ex, i, q)).join('')}
        </div>
        ${!q.submitted ? `<div class="row" style="margin-top:16px"><span class="small muted" style="flex:1">共 ${g.exercises.length} 题，全部作答后提交</span><button class="btn primary" id="gq-submit">${icon('check')} 提交答案</button></div>` : ''}
      </div>
    </div>`;
  },
  mount(params) {
    const g = groupById(params.id); if (!g) return;
    const q = GROUP_QUIZ[g.id];
    $$('[data-gq-opt]').forEach(btn => btn.addEventListener('click', () => {
      if (q.submitted) return;
      q.answers[+btn.dataset.q] = +btn.dataset.gqOpt;
      const wrap = btn.closest('[data-gq]');
      $$('[data-gq-opt]', wrap).forEach(b => b.classList.remove('on'));
      btn.classList.add('on');
    }));
    const sub = $('#gq-submit');
    if (sub) sub.addEventListener('click', async () => {
      const unanswered = g.exercises.filter((ex, i) => q.answers[i] == null).length;
      if (unanswered) { toast(`还有 ${unanswered} 题未作答`, 'warn'); return; }
      q.submitted = true;
      let correct = 0;
      for (let i = 0; i < g.exercises.length; i++) {
        const ex = g.exercises[i]; const ok = isGroupAnswerCorrect(ex, q.answers[i]);
        if (ok) correct++;
        else {
          await SRS.recordResult({ type: 'synonym', refId: g.id, prompt: ex.sentence || `${ex.a} / ${ex.b}`, answer: groupAnswerText(ex) },
            false, { given: groupAnswerText(ex, q.answers[i]), source: 'synonym' });
        }
      }
      await logSession({ kind: 'synonym', count: g.exercises.length, correct, ref: g.id });
      toast(`得分 ${correct} / ${g.exercises.length}`, correct === g.exercises.length ? 'ok' : 'warn');
      renderRoute();
    });
    const retry = $('#gq-retry');
    if (retry) retry.addEventListener('click', () => { GROUP_QUIZ[g.id] = { answers: {}, submitted: false }; renderRoute(); });
  }
};

function isGroupAnswerCorrect(ex, ans) {
  if (ans == null) return false;
  if (ex.type === 'swap') return (ans === 0) === !!ex.answer;
  return ans === ex.answer;
}
function groupAnswerText(ex, ans) {
  if (ex.type === 'swap') return ans === 0 ? '可以互换' : '不能互换';
  return ans == null ? '' : (ex.options[ans] || '');
}
function renderGroupExercise(ex, i, q) {
  const answered = q.answers[i];
  const correct = q.submitted && isGroupAnswerCorrect(ex, answered);
  if (ex.type === 'swap') {
    return `<div data-gq="${i}">
      <div class="qmeta"><span class="badge">第 ${i + 1} 题 · 互换判断</span></div>
      <div style="font-size:14px;margin-bottom:10px">在下面这句话中，<b class="en">${esc(ex.a)}</b> 与 <b class="en">${esc(ex.b)}</b> 能否互换？</div>
      <div class="example" style="margin-bottom:10px"><div class="en">${esc(ex.sentence)}</div></div>
      <div class="option-list">
        ${['可以互换', '不能互换'].map((opt, oi) => {
          const isAns = (oi === 1) === !!ex.answer;
          const cls = q.submitted ? (isAns ? 'correct' : (answered === oi ? 'wrong' : 'dim')) : (answered === oi ? 'selected' : '');
          return `<button class="option ${cls}" data-gq-opt="${oi}" data-q="${i}" ${q.submitted ? 'disabled' : ''}><span class="key">${oi === 0 ? 'A' : 'B'}</span><span>${opt}</span></button>`;
        }).join('')}
      </div>
      ${q.submitted ? `<div class="explain" style="margin-top:10px"><b>${correct ? '正确' : '再想一想'}：</b>${esc(ex.explanation)}</div>` : ''}
    </div>`;
  }
  if (ex.type === 'zhchoice') {
    return `<div data-gq="${i}">
      <div class="qmeta"><span class="badge">第 ${i + 1} 题 · 中文语境选择</span><span>根据中文语境选出最恰当的英语表达</span></div>
      <div style="font-size:15px;line-height:1.8;margin-bottom:11px">${esc(ex.sentence)}</div>
      <div class="option-list">
        ${ex.options.map((opt, oi) => {
          const isAns = oi === ex.answer;
          const cls = q.submitted ? (isAns ? 'correct' : (answered === oi ? 'wrong' : 'dim')) : (answered === oi ? 'selected' : '');
          return `<button class="option ${cls}" data-gq-opt="${oi}" data-q="${i}" ${q.submitted ? 'disabled' : ''}><span class="key">${String.fromCharCode(65 + oi)}</span><span class="en">${esc(opt)}</span></button>`;
        }).join('')}
      </div>
      ${q.submitted ? `<div class="explain" style="margin-top:10px"><b>${correct ? '正确' : '答案：' + esc(ex.options[ex.answer]) + '。'}</b> ${esc(ex.explanation)}</div>` : ''}
    </div>`;
  }
  return `<div data-gq="${i}">
    <div class="qmeta"><span class="badge">第 ${i + 1} 题 · 语境选择</span><span>选择最贴合语境的一项</span></div>
    <div style="font-size:15px;line-height:1.7;margin-bottom:4px" class="en">${esc(ex.sentence)}</div>
    <div class="small muted" style="margin-bottom:11px">${esc(ex.zh || '')}</div>
    <div class="option-list">
      ${ex.options.map((opt, oi) => {
        const isAns = oi === ex.answer;
        const cls = q.submitted ? (isAns ? 'correct' : (answered === oi ? 'wrong' : 'dim')) : (answered === oi ? 'selected' : '');
        return `<button class="option ${cls}" data-gq-opt="${oi}" data-q="${i}" ${q.submitted ? 'disabled' : ''}><span class="key">${String.fromCharCode(65 + oi)}</span><span class="en">${esc(opt)}</span></button>`;
      }).join('')}
    </div>
    ${q.submitted ? `<div class="explain" style="margin-top:10px"><b>${correct ? '正确' : '答案：' + esc(ex.options[ex.answer]) + '。'}</b> ${esc(ex.explanation)}</div>` : ''}
  </div>`;
}

/* ---------------- Collocations ---------------- */
let PHRASE_FILTER = { q: '', prep: '全部' };
let PHRASE_DRILL = null;
const PHRASE_MODE_LABEL = { listen: '词组听写', prep: '介词填空', choice: '搭配选择', fix: '搭配纠错', zh: '中文默写英文', cloze: '例句填空' };

VIEWS.collocations = {
  title: '词组搭配',
  render() {
    if (PHRASE_DRILL) return renderPhraseDrill();
    const preps = ['全部', ...Array.from(new Set(STATE.phrases.map(p => (p.prep || '').replace(/为介词$/, '')).filter(p => p && p !== '无介词')))];
    const list = STATE.phrases.filter(p => {
      if (PHRASE_FILTER.prep !== '全部' && !(p.prep || '').includes(PHRASE_FILTER.prep)) return false;
      const q = PHRASE_FILTER.q.trim().toLowerCase();
      return !q || [p.phrase, p.zh, p.word, p.scene, p.structure].join(' ').toLowerCase().includes(q);
    });
    return `
    ${pageHead('词组与固定搭配', '搭配的难点通常不是单词，而是介词、冠词和结构。先看结构，再用例句记。', `
      <button class="btn" data-nav="#/exercises?mode=collocation">${icon('target')} 综合练习</button>`)}
    <div class="card pad" style="margin-bottom:16px">
      <div class="row wrap" style="gap:10px">
        <div class="search-wrap" style="flex:1;min-width:220px">${icon('search')}<input class="input" id="ph-search" placeholder="搜索词组、中文或中心词…" value="${esc(PHRASE_FILTER.q)}"></div>
        <select class="select" id="ph-prep" style="width:auto">${preps.map(p => `<option ${PHRASE_FILTER.prep === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
      </div>
      <div class="row wrap" style="margin-top:12px;justify-content:space-between;gap:10px">
        <div class="row wrap" id="ph-drill-start" style="gap:7px">
          <button class="chip" data-drill="listen">${icon('headphones')} 词组听写</button>
          <button class="chip" data-drill="zh">中文默写</button>
          <button class="chip" data-drill="prep">介词填空</button>
          <button class="chip" data-drill="choice">搭配选择</button>
          <button class="chip" data-drill="cloze">例句填空</button>
          <button class="chip" data-drill="fix">纠错</button>
        </div>
        <span class="small muted">${list.length} / ${STATE.phrases.length} 个词组</span>
      </div>
    </div>
    ${list.length ? `<div class="grid g2">${list.map(p => `<article class="card card-hover">
      <div class="card-b">
        <div class="row" style="align-items:flex-start;gap:8px">
          <div style="flex:1">
            <div class="en" style="font-size:17px;font-weight:680">${esc(p.phrase)}</div>
            <div class="small" style="margin-top:2px">${esc(p.zh)}</div>
          </div>
          ${speakBtn(p.phrase, { times: 1 })}
        </div>
        <div class="chip-row" style="margin-top:10px">
          <span class="badge info">${esc(p.structure || '')}</span>
          <span class="badge ${p.prep && p.prep !== '无介词' ? 'warn' : ''}">${esc(p.prep || '无介词')}</span>
          ${p.word ? `<a class="chip static" href="#/word/${(STATE.words.find(w => w.word === p.word) || {}).id || ''}">${esc(p.word)}</a>` : ''}
        </div>
        <div class="example" style="margin-top:11px">
          <div class="row" style="align-items:flex-start;gap:8px"><div style="flex:1"><div class="en">${highlight(p.example, p.word)}</div><div class="zh">${esc(p.exampleZh)}</div></div>${speakBtn(p.example, { times: 1 })}</div>
        </div>
        <div class="row" style="margin-top:9px;align-items:flex-start;gap:6px"><span style="color:var(--muted);margin-top:2px">${icon('alert')}</span><div class="tiny muted">${esc(p.errors || '')}</div></div>
        <div class="tiny muted" style="margin-top:6px">使用场景：${esc(p.scene || '—')}</div>
      </div>
    </article>`).join('')}</div>` : emptyState('没有匹配的词组', '试试清空搜索或切换介词筛选。', `<button class="btn" id="ph-reset">重置</button>`)}
    `;
  },
  mount() {
    if (PHRASE_DRILL) { mountPhraseDrill(); return; }
    const s = $('#ph-search');
    if (s) s.addEventListener('input', debounce(() => {
      PHRASE_FILTER.q = s.value; renderRoute();
      setTimeout(() => { const i = $('#ph-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0);
    }, 200));
    const sel = $('#ph-prep'); if (sel) sel.addEventListener('change', () => { PHRASE_FILTER.prep = sel.value; renderRoute(); });
    const reset = $('#ph-reset'); if (reset) reset.addEventListener('click', () => { PHRASE_FILTER = { q: '', prep: '全部' }; renderRoute(); });
    $$('[data-drill]').forEach(b => b.addEventListener('click', () => startPhraseDrill(b.dataset.drill)));
  }
};

function startPhraseDrill(mode) {
  const pool = sample(STATE.phrases, Math.min(8, STATE.phrases.length));
  const items = pool.map(p => {
    if (mode === 'zh') {
      return { mode, phrase: p, prompt: p.zh, answer: p.phrase, type: 'word', hint: p.phrase };
    }
    if (mode === 'cloze') {
      if (p.cloze) return { mode, phrase: p, prompt: p.cloze, answer: p.phrase, type: 'word', hint: p.zh };
      const safe = p.phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const blanked = (p.example || '').replace(new RegExp(safe, 'i'), '_____');
      if (!p.example || blanked === p.example) return null;
      return { mode, phrase: p, prompt: blanked, answer: p.phrase, type: 'word', hint: p.zh };
    }
    if (mode === 'prep') {
      const prep = (p.prep || '').replace(/为介词$/, '');
      if (!prep || prep === '无介词') return null;
      const blanked = p.phrase.replace(new RegExp('\\b' + prep + '\\b'), '___');
      return { mode, phrase: p, prompt: blanked, answer: prep, type: 'word', hint: p.zh };
    }
    if (mode === 'choice') {
      const others = sample(STATE.phrases.filter(x => x.id !== p.id), 3).map(x => x.phrase);
      return { mode, phrase: p, prompt: p.zh, answer: p.phrase, options: shuffle([p.phrase, ...others]), type: 'choice' };
    }
    if (mode === 'fix') {
      const prep = (p.prep || '').replace(/为介词$/, '');
      if (!prep || prep === '无介词') return null;
      const wrongs = ['to', 'of', 'on', 'for', 'with', 'in'].filter(x => x !== prep);
      const wrong = wrongs[Math.floor(Math.random() * wrongs.length)];
      return { mode, phrase: p, prompt: p.phrase.replace(new RegExp('\\b' + prep + '\\b'), wrong), answer: p.phrase, type: 'word', hint: p.zh };
    }
    return { mode, phrase: p, prompt: p.phrase, answer: p.phrase, type: 'word', hint: p.zh, listen: true };
  }).filter(Boolean);
  if (!items.length) { toast('这类练习需要带介词的词组，当前数据不足', 'warn'); return; }
  PHRASE_DRILL = { mode, items, idx: 0, score: 0, checked: false, given: '', selected: null, results: [] };
  renderRoute();
}

function renderPhraseDrill() {
  const d = PHRASE_DRILL;
  if (d.idx >= d.items.length) return renderPhraseResult();
  const it = d.items[d.idx];
  const modeLabel = PHRASE_MODE_LABEL[d.mode] || '词组训练';
  return `
  ${pageHead(modeLabel, `${it.phrase.zh} · 第 ${d.idx + 1} / ${d.items.length} 题`, `<button class="btn ghost" id="pd-exit">${icon('x')} 退出训练</button>`)}
  <div style="max-width:720px;margin:0 auto">
    <div class="progress" style="margin-bottom:16px"><i style="width:${(d.idx / d.items.length) * 100}%"></i></div>
    <div class="card pad">
      <div class="qmeta"><span class="badge">${modeLabel}</span><span>${it.phrase.structure || ''}</span></div>
      ${d.mode === 'listen' ? `<div class="prompt-box"><div class="prompt-en">${icon('headphones', 'xl')}</div><button class="btn primary lg" id="pd-play">${icon('volume')} 播放词组</button><div class="prompt-sub">听发音，写出完整词组</div></div>` : ''}
      ${d.mode === 'zh' ? `<div class="prompt-box"><div class="prompt-zh">${esc(it.prompt)}</div><div class="prompt-sub">写出对应的完整英语词组</div></div>` : ''}
      ${d.mode === 'cloze' ? `<div class="prompt-box"><div class="en" style="font-size:19px;line-height:1.7;max-width:620px">${esc(it.prompt)}</div><div class="small muted">${esc(it.hint)} · 填入缺失的固定搭配</div></div>` : ''}
      ${d.mode === 'prep' ? `<div class="prompt-box"><div class="en" style="font-size:28px;font-weight:650">${esc(it.prompt)}</div><div class="small muted">${esc(it.hint)} · 填入正确的介词</div></div>` : ''}
      ${d.mode === 'choice' ? `<div class="prompt-box"><div class="prompt-zh">${esc(it.prompt)}</div><div class="prompt-sub">选择最准确的英语搭配</div></div>` : ''}
      ${d.mode === 'fix' ? `<div class="prompt-box"><div class="en" style="font-size:26px;font-weight:650">${esc(it.prompt)}</div><div class="small muted">${esc(it.hint)} · 找出搭配错误并写出正确词组</div></div>` : ''}
      ${d.mode === 'choice' ? `<div class="option-list" style="margin-top:14px">${it.options.map((o, oi) => `<button class="option ${d.selected === oi ? 'selected' : ''}" data-pd-opt="${oi}"><span class="key">${String.fromCharCode(65 + oi)}</span><span class="en">${esc(o)}</span></button>`).join('')}</div>` : `<div class="answer-line" style="margin-top:14px"><input class="answer-input" id="pd-input" placeholder="输入答案…" autocomplete="off" spellcheck="false" value="${esc(d.given)}"></div>`}
      <div class="row" style="margin-top:12px;gap:8px">
        <button class="btn primary" id="pd-check" style="flex:1">${icon('check')} 检查答案 <span class="kbd" style="margin-left:4px">↵</span></button>
        <button class="btn" id="pd-skip">跳过</button>
      </div>
      ${d.checked ? renderPhraseFeedback(d) : ''}
    </div>
  </div>`;
}

function renderPhraseFeedback(d) {
  const it = d.items[d.idx];
  const ok = d.lastOk;
  return `<div class="feedback ${ok ? 'ok' : 'bad'}" style="margin-top:14px" id="pd-feedback">
    <div class="row"><b style="flex:1">${ok ? '正确' : '再看一下'}</b><span class="badge ${ok ? 'ok' : 'bad'}">${ok ? '已记入练习' : '已加入错题'}</span></div>
    <div style="margin-top:8px">${ok ? '' : `标准答案：<b class="en">${esc(it.answer)}</b>`}</div>
    <div class="small" style="margin-top:6px">${esc(it.phrase.zh)} · ${esc(it.phrase.prep || '')}</div>
    <div class="tiny muted" style="margin-top:4px">${esc(it.phrase.errors || '')}</div>
    <div class="row" style="margin-top:11px"><button class="btn sm" id="pd-replay">${icon('volume')} 再听一次</button><span class="spacer"></span><button class="btn sm primary" id="pd-next">下一题 ${icon('arrowRight')}</button></div>
  </div>`;
}

function renderPhraseResult() {
  const d = PHRASE_DRILL;
  const total = d.items.length;
  return `${pageHead('训练完成', `${PHRASE_MODE_LABEL[d.mode] || '词组训练'} · 得分 ${d.score} / ${total}`, `<button class="btn ghost" id="pd-exit">${icon('x')} 退出</button>`)}
  <div class="card pad" style="max-width:640px;margin:0 auto;text-align:center">
    <div class="ring" style="--v:${Math.round(d.score / total * 100)};width:110px;height:110px;flex-basis:110px;margin:0 auto 14px"><span style="font-size:22px">${Math.round(d.score / total * 100)}%</span></div>
    <h2>${d.score === total ? '全部正确。' : d.score >= total * 0.7 ? '掌握得不错，留意错题。' : '建议回到词组卡片再看一遍。'}</h2>
    <p class="small muted">答对 ${d.score} 题，答错 ${total - d.score} 题。错题已按词组加入复习队列。</p>
    <div class="btn-row" style="justify-content:center;margin-top:16px"><button class="btn" data-nav="#/collocations">返回词组</button><button class="btn primary" id="pd-again">再练一组</button><button class="btn" data-nav="#/review">去复习</button></div>
  </div>`;
}

function mountPhraseDrill() {
  const d = PHRASE_DRILL;
  const exit = $('#pd-exit'); if (exit) exit.addEventListener('click', () => { PHRASE_DRILL = null; renderRoute(); });
  const again = $('#pd-again'); if (again) again.addEventListener('click', () => startPhraseDrill(d.mode));
  if (d.idx >= d.items.length) return;
  const it = d.items[d.idx];
  const play = () => {
    Speech.playWord(it.phrase.phrase, { times: 1 });
    $('#pd-play')?.classList.add('playing');
    setTimeout(() => $('#pd-play')?.classList.remove('playing'), 1200);
  };
  const playBtn = $('#pd-play'); if (playBtn) { playBtn.addEventListener('click', play); setTimeout(play, 350); }
  const input = $('#pd-input');
  if (input) {
    input.focus();
    input.addEventListener('input', () => { d.given = input.value; });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); checkPhrase(); } });
  }
  $$('[data-pd-opt]').forEach(b => b.addEventListener('click', () => {
    d.selected = +b.dataset.pdOpt;
    $$('[data-pd-opt]').forEach(x => x.classList.remove('correct'));
    b.classList.add('correct');
  }));
  const check = $('#pd-check'); if (check) check.addEventListener('click', checkPhrase);
  const skip = $('#pd-skip'); if (skip) skip.addEventListener('click', () => { d.checked = true; d.lastOk = false; d.score += 0; d.results.push(false); renderRoute(); });
  const next = $('#pd-next'); if (next) next.addEventListener('click', () => { d.idx++; d.checked = false; d.given = ''; d.selected = null; renderRoute(); });
  const replay = $('#pd-replay'); if (replay) replay.addEventListener('click', () => Speech.speak(it.phrase.phrase));
}

async function checkPhrase() {
  const d = PHRASE_DRILL; if (!d || d.checked) return;
  const it = d.items[d.idx];
  let given = '', ok = false;
  if (d.mode === 'choice') {
    if (d.selected == null) { toast('请选择一个选项', 'warn'); return; }
    given = it.options[d.selected]; ok = given === it.answer;
  } else {
    const inp = $('#pd-input'); given = (inp ? inp.value : '').trim();
    if (!given) { toast('先写下答案', 'warn'); return; }
    ok = GRADING.normKey(given) === GRADING.normKey(it.answer);
  }
  d.checked = true; d.lastOk = ok; if (ok) d.score++;
  d.results.push(ok);
  if (!ok) {
    await SRS.recordResult({ type: 'phrase', refId: it.phrase.id, prompt: it.prompt, answer: it.answer }, false, { given, source: 'collocation' });
  } else {
    await SRS.recordResult({ type: 'phrase', refId: it.phrase.id, prompt: it.prompt, answer: it.answer }, true, { given, source: 'collocation' });
  }
  await logSession({ kind: 'phrase', count: 1, correct: ok ? 1 : 0 });
  renderRoute();
}

/* ---------------- Sentences ---------------- */
let SENT_FILTER = { q: '' };
VIEWS.sentences = {
  title: '例句学习',
  render() {
    const all = [];
    /* 与首页/单词学习一致：默认不含认知词；设置里开启后恢复全量 */
    visibleWords().forEach(w => (w.examples || []).forEach((ex, i) => all.push({ w, ex, i })));
    const q = SENT_FILTER.q.trim().toLowerCase();
    const list = all.filter(x => !q || (x.ex.en + x.ex.zh + x.w.word).toLowerCase().includes(q));
    return `
    ${pageHead('例句与语境', `共 ${all.length} 个例句。点击“挖空”检查自己是否能在语境中写出目标词。`, `
      <button class="btn" id="sent-listen">${icon('headphones')} 句子听写</button>`)}
    <div class="card pad" style="margin-bottom:16px">
      <div class="row wrap" style="gap:10px">
        <div class="search-wrap" style="flex:1;min-width:220px">${icon('search')}<input class="input" id="sent-search" placeholder="搜索例句、翻译或目标词…" value="${esc(SENT_FILTER.q)}"></div>
        <span class="small muted">${list.length} 个例句</span>
      </div>
    </div>
    ${list.length ? `<div class="grid g2">${list.map(x => `<article class="card">
      <div class="card-b">
        <div class="row" style="align-items:flex-start;gap:8px">
          <div style="flex:1"><div class="en" style="font-size:14.5px;line-height:1.65">${highlightStem(x.ex.en, x.w.word)}</div><div class="small muted" style="margin-top:5px">${esc(x.ex.zh)}</div></div>
          ${speakBtn(x.ex.en, { times: 1 })}
        </div>
        <div class="row" style="margin-top:11px;padding-top:10px;border-top:1px solid var(--border)">
          <a class="badge info" href="#/word/${x.w.id}">${esc(x.w.word)}</a>
          <span class="spacer"></span>
          <button class="btn sm ghost" data-cloze="${x.w.id}" data-ex="${x.i}">${icon('edit')} 挖空</button>
          <button class="btn sm ghost" data-sentdict="${x.w.id}" data-ex="${x.i}">${icon('headphones')} 整句听写</button>
        </div>
      </div>
    </article>`).join('')}</div>` : emptyState('没有匹配的例句', '换个关键词试试。')}
    `;
  },
  mount() {
    const s = $('#sent-search');
    if (s) s.addEventListener('input', debounce(() => { SENT_FILTER.q = s.value; renderRoute(); setTimeout(() => { const i = $('#sent-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 200));
    const l = $('#sent-listen'); if (l) l.addEventListener('click', () => openSentenceDictation());
    $$('[data-cloze]').forEach(b => b.addEventListener('click', () => openCloze(wordById(b.dataset.cloze), +b.dataset.ex)));
    $$('[data-sentdict]').forEach(b => b.addEventListener('click', () => openSentenceDictation(wordById(b.dataset.sentdict)?.examples?.[+b.dataset.ex])));
  }
};

function openCloze(w, exIdx) {
  if (!w) return;
  const ex = w.examples[exIdx];
  const stem = w.word.length > 5 ? w.word.slice(0, w.word.length - 2) : w.word;
  const re = new RegExp(stem + '[a-z]*', 'i');
  const match = ex.en.match(re);
  const blanked = match ? ex.en.replace(match[0], '_____') : ex.en.replace(w.word, '_____');
  const answer = match ? match[0] : w.word;
  const host = openModal({
    title: '例句挖空',
    body: `<div class="example" style="margin-bottom:14px"><div class="en">${esc(blanked)}</div><div class="zh">${esc(ex.zh)}</div></div>
      <div class="row" style="margin-bottom:8px"><span class="badge info">提示</span><span class="small muted">目标词：${esc(w.meaning)}</span></div>
      <input class="answer-input" id="cloze-input" style="width:100%" placeholder="填入缺失的单词…" autocomplete="off" spellcheck="false">
      <div id="cloze-fb" style="margin-top:12px"></div>`,
    footer: `<button class="btn" id="cloze-play">${icon('volume')} 播放整句</button><span class="spacer"></span><button class="btn primary" id="cloze-check">检查</button>`
  });
  const input = $('#cloze-input', host); input.focus();
  $('#cloze-play', host).addEventListener('click', () => Speech.speak(ex.en));
  const check = async () => {
    const g = input.value.trim();
    if (!g) { toast('先填写答案', 'warn'); return; }
    const r = GRADING.grade({ type: 'word', answer }, g);
    $('#cloze-fb', host).innerHTML = `<div class="feedback ${r.status === 'correct' ? 'ok' : 'bad'}">
      <div class="row"><b style="flex:1">${r.status === 'correct' ? '正确' : '答案是 ' + esc(answer)}</b><span class="badge ${r.status === 'correct' ? 'ok' : 'bad'}">${r.status === 'correct' ? '拼写正确' : '已加入错题'}</span></div>
      <div class="diff" style="margin-top:6px">${GRADING.diffHtml(answer, g)}</div>
      <div class="small muted" style="margin-top:4px">${esc(ex.zh)}</div></div>`;
    if (r.status === 'correct') await SRS.recordResult({ type: 'word', refId: w.id, prompt: ex.en, answer }, true, { given: g, source: 'cloze' });
    else await SRS.recordResult({ type: 'word', refId: w.id, prompt: ex.en, answer }, false, { given: g, source: 'cloze' });
    await logSession({ kind: 'cloze', count: 1, correct: r.status === 'correct' ? 1 : 0 });
  };
  $('#cloze-check', host).addEventListener('click', check);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); check(); } });
}

function openSentenceDictation(fixedEx) {
  const pool = fixedEx ? [{ w: STATE.words.find(w => (w.examples || []).includes(fixedEx)), ex: fixedEx }]
    : sample(visibleWords().flatMap(w => (w.examples || []).map(ex => ({ w, ex }))), 5);
  const items = pool.filter(x => x.w).map(x => ({ w: x.w, ex: x.ex }));
  if (!items.length) return;
  let idx = 0, score = 0, checking = false;
  const host = openModal({
    title: '句子听写',
    wide: true,
    body: '<div id="sd-body"></div>',
    footer: `<button class="btn" id="sd-replay">${icon('volume')} 重播</button><span class="spacer"></span><button class="btn primary" id="sd-check">检查并继续</button>`
  });
  const body = $('#sd-body', host);
  const render = () => {
    if (idx >= items.length) {
      body.innerHTML = `<div class="center" style="padding:20px"><div class="ring" style="--v:${Math.round(score / items.length * 100)};margin:0 auto 12px"><span>${Math.round(score / items.length * 100)}%</span></div><h2>完成 ${score} / ${items.length}</h2><p class="small muted">整句听写允许标点差异，但单词遗漏会计入错误。</p><div class="btn-row" style="justify-content:center"><button class="btn" data-modal-close>关闭</button><button class="btn primary" id="sd-again">再来一组</button></div></div>`;
      $('#sd-again', host)?.addEventListener('click', () => { closeModal(); openSentenceDictation(); });
      return;
    }
    const it = items[idx];
    body.innerHTML = `<div class="qmeta"><span class="badge">第 ${idx + 1} / ${items.length} 句</span><span>先听，再写下整句</span></div>
      <div class="prompt-box" style="min-height:120px"><button class="btn primary" id="sd-play">${icon('volume')} 播放句子</button><div class="prompt-sub">可重复播放</div></div>
      <textarea class="textarea" id="sd-input" style="margin-top:12px;min-height:84px;font-family:var(--font-en);font-size:15px" placeholder="写下你听到的完整句子…" spellcheck="false"></textarea>
      <div class="small muted" style="margin-top:6px">提示：${esc(it.ex.zh)}</div>
      <div id="sd-fb" style="margin-top:10px"></div>`;
    const input = $('#sd-input', host); input.focus();
    const play = () => Speech.speak(it.ex.en);
    $('#sd-play', host).addEventListener('click', play);
    setTimeout(play, 300);
  };
  const check = async () => {
    if (idx >= items.length || checking) return;
    const it = items[idx]; const input = $('#sd-input', host);
    const g = input.value.trim();
    if (!g) { toast('先写出你听到的句子', 'warn'); return; }
    checking = true;
    $('#sd-check', host).disabled = true;
    const r = GRADING.grade({ type: 'sentence', answer: it.ex.en }, g);
    const ok = r.status === 'correct';
    if (r.status === 'unconfirmed') return;
    if (ok) score++;
    $('#sd-fb', host).innerHTML = `<div class="feedback ${ok ? 'ok' : r.status === 'partial' ? 'warn' : 'bad'}">
      <div class="row"><b style="flex:1">${ok ? '正确' : r.status === 'partial' ? '部分正确' : '需要再听一遍'}</b><span class="badge">${ok ? '整句正确' : '标准句已显示'}</span></div>
      <div class="small" style="margin-top:6px">${esc(it.ex.en)}</div><div class="tiny muted">${esc(it.ex.zh)}</div>
      <div class="diff" style="margin-top:6px">${GRADING.diffHtml(it.ex.en, g)}</div>
      <div class="small" style="margin-top:5px">${esc(r.notes.join('；'))}</div></div>`;
    await SRS.recordResult({ type: 'sentence', refId: it.w.id, prompt: it.ex.en, answer: it.ex.en }, ok, { given: g, source: 'sentence' });
    await logSession({ kind: 'sentence', count: 1, correct: ok ? 1 : 0 });
    idx++;
    $('#sd-check', host).textContent = idx >= items.length ? '查看结果' : '下一句';
    $('#sd-check', host).dataset.done = '1';
    setTimeout(() => {
      checking = false;
      render();
      const btn = $('#sd-check', host);
      if (btn) { btn.disabled = false; btn.textContent = idx >= items.length ? '查看结果' : '检查并继续'; }
    }, 1300);
  };
  $('#sd-check', host).addEventListener('click', check);
  $('#sd-replay', host).addEventListener('click', () => { if (idx < items.length) Speech.speak(items[idx].ex.en); });
  render();
}
