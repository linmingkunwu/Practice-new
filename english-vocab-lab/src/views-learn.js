/* ============================================================
   学习页面：首页 / 单词学习 / 单词档案
   ============================================================ */
const VIEWS = {};

function pageHead(title, desc, actions = '') {
  return `<div class="page-head">
    <div class="grow"><h1 class="page-title">${esc(title)}</h1>${desc ? `<div class="page-desc">${desc}</div>` : ''}</div>
    ${actions ? `<div class="head-actions">${actions}</div>` : ''}
  </div>`;
}

function statCard(label, value, foot = '', opts = {}) {
  return `<div class="stat ${opts.accent ? 'accent' : ''}">
    <div class="stat-label">${opts.icon ? icon(opts.icon) : ''}${esc(label)}</div>
    <div class="stat-value">${value}</div>
    ${foot ? `<div class="stat-foot">${foot}</div>` : ''}
  </div>`;
}

function statusBadge(status) {
  const map = { new: ['muted', '未学习'], learning: ['info', '学习中'], shaky: ['bad', '尚未掌握'], basic: ['warn', '基本掌握'], mastered: ['ok', '已掌握'] };
  const [cls, label] = map[status] || map.new;
  return `<span class="badge ${cls}">${label}</span>`;
}

function speakBtn(text, { lang = SETTINGS.accent, times = 1, title = '播放发音', cls = '' } = {}) {
  return `<button class="speak-btn ${cls}" data-speak="${esc(text)}" data-lang="${lang}" data-times="${times}" title="${esc(title)}" aria-label="${esc(title)}">${icon('volume')}</button>`;
}

function highlightStem(text, word) {
  if (!word) return esc(text);
  const stem = word.length > 5 ? word.slice(0, word.length - 2) : word;
  const re = new RegExp('(' + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[a-z]*)', 'ig');
  return esc(text).replace(re, '<mark>$1</mark>');
}

function computeStreak() {
  const days = new Set(STATE.sessions.map(s => todayKey(s.at)));
  if (!days.size) return 0;
  let streak = 0;
  for (let i = 0; i < 366; i++) {
    const k = dateKeyOffset(-i);
    if (days.has(k)) streak++;
    else if (i === 0) continue; // 今天还没学，不打断连续记录
    else break;
  }
  return streak;
}

function studyMinutes() {
  const secs = STATE.sessions.reduce((n, s) => n + (s.duration || (s.count || 0) * 18), 0);
  return Math.round(secs / 60);
}

function statusCounts() {
  const c = { new: 0, learning: 0, shaky: 0, basic: 0, mastered: 0 };
  visibleWords().forEach(w => { c[w.status || 'new'] = (c[w.status || 'new'] || 0) + 1; });
  return c;
}

function dueMistakes() { return SRS.due(); }

function trendSvg(days = 7) {
  const values = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = dateKeyOffset(-i);
    const ss = STATE.sessions.filter(s => todayKey(s.at) === key);
    values.push({ key, count: ss.reduce((n, s) => n + (s.count || 0), 0), correct: ss.reduce((n, s) => n + (s.correct || 0), 0) });
  }
  const max = Math.max(1, ...values.map(v => v.count));
  const w = 320, h = 96, pad = 6, bw = (w - pad * 2) / days;
  const bars = values.map((v, i) => {
    const bh = Math.round((v.count / max) * (h - 26));
    const x = pad + i * bw + bw * 0.18, y = h - 18 - bh;
    return `<rect x="${x.toFixed(1)}" y="${y}" width="${(bw * 0.64).toFixed(1)}" height="${bh}" rx="3" fill="var(--accent)" opacity="${v.count ? 0.9 : 0.12}"></rect>
      <text x="${(x + bw * 0.32).toFixed(1)}" y="${h - 5}" text-anchor="middle" font-size="8" fill="var(--muted)">${['日','一','二','三','四','五','六'][new Date(v.key.replace(/-/g, '/')).getDay()]}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:112px;overflow:visible">
    <line x1="0" y1="${h - 18}" x2="${w}" y2="${h - 18}" stroke="var(--border)" stroke-width="1"></line>${bars}
  </svg>`;
}

/* ---------------- Dashboard ---------------- */
VIEWS.dashboard = {
  title: '首页',
  render() {
    const t = SRS.todayCorrect();
    const goal = SETTINGS.dailyGoal || 20;
    const studied = t.total;
    const goalPct = clamp(Math.round(studied / goal * 100), 0, 100);
    const due = dueMistakes();
    const counts = statusCounts();
    const hour = new Date().getHours();
    const greet = hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
    const nextWord = visibleWords().filter(w => (w.status || 'new') !== 'mastered').sort((a, b) => (a.stats?.seen || 0) - (b.stats?.seen || 0))[0];
    const recentHw = STATE.homework.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 3);
    const weak = STATE.mistakes.filter(m => m.type === 'word' && m.status === 'shaky').slice(0, 6).map(m => wordById(m.refId)).filter(Boolean);
    return `
    ${pageHead(`${greet}，今天也来练一组吧`, '听写给纸笔练习留出一点时间，比一次性背很多更有效。', `
      <button class="btn" data-nav="#/ocr">${icon('camera')} 批改手写作业</button>
      <button class="btn primary" data-nav="#/dictation">${icon('headphones')} 开始听写</button>`)}
    <div class="grid" style="grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);align-items:stretch">
      <div class="hero-card">
        <div class="row" style="justify-content:space-between;align-items:flex-start">
          <div>
            <h2>${studied ? '保持节奏，今天已练 ' + studied + ' 题' : '今天还没有开始'}</h2>
            <p>${studied ? `正确率 ${pct(t.rate)}，${due.length ? `还有 ${due.length} 个词等待复习` : '复习队列已清空'}` : '从 10 个单词的短听写开始，完成后再去对照答案。'}</p>
          </div>
          <div class="ring on-accent" style="--v:${goalPct}"><span>${goalPct}%</span></div>
        </div>
        <div class="hero-stats">
          <div class="hero-stat"><b>${counts.mastered}</b><span>已掌握单词</span></div>
          <div class="hero-stat"><b>${due.length}</b><span>待复习</span></div>
          <div class="hero-stat"><b>${computeStreak()}</b><span>连续学习天数</span></div>
          <div class="hero-stat"><b>${goal - Math.min(goal, studied) > 0 ? goal - Math.min(goal, studied) : 0}</b><span>距离今日目标</span></div>
        </div>
        <div class="hero-actions">
          <button class="btn" data-nav="#/review">${icon('refresh')} 复习 ${due.length || ''}</button>
          <button class="btn ghost" data-nav="#/synonyms">${icon('layers')} 近义词辨析</button>
          <button class="btn ghost" data-nav="${nextWord ? '#/word/' + nextWord.id : '#/vocabulary'}">${icon('bookOpen')} 继续学习</button>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><h3>本周练习</h3><span class="badge info">${STATE.sessions.filter(s => Date.now() - s.at < 7 * 864e5).reduce((n, s) => n + (s.count || 0), 0)} 题</span></div>
        <div class="card-b" style="padding-top:6px">${trendSvg(7)}
          <div class="row" style="justify-content:space-between;margin-top:6px">
            <span class="small muted">每日完成题量</span>
            <span class="small muted">累计 ${studyMinutes()} 分钟</span>
          </div>
        </div>
      </div>
    </div>

    <div class="grid g4" style="margin-top:16px">
      ${statCard('词库单词', visibleWords().length, `词组 ${STATE.phrases.length} · 辨析 ${STATE.groups.length} 组${STATE.words.filter(isCognitiveWord).length ? ` · 认知词 ${STATE.words.filter(isCognitiveWord).length} 未计入` : ''}`, { icon: 'library' })}
      ${statCard('今日正确率', studied ? pct(t.rate) : '—', studied ? `${t.correct} / ${t.total} 题` : '完成一组后显示', { icon: 'target' })}
      ${statCard('错题总数', STATE.mistakes.length, `其中 ${STATE.mistakes.filter(m => m.status === 'shaky').length} 个待攻克`, { icon: 'alert' })}
      ${statCard('最长连续', computeStreak() + ' 天', '每天完成任意练习即计入', { icon: 'flame' })}
    </div>

    <div class="grid" style="grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);margin-top:16px">
      <div class="card">
        <div class="card-h"><h3>今日任务</h3><span class="small muted">按顺序完成即可</span></div>
        <div class="card-b" style="padding-top:6px">
          <div class="today-list">
            <div class="today-item">
              <div class="today-ico ${due.length ? '' : 'green'}">${icon(due.length ? 'refresh' : 'check')}</div>
              <div class="today-main"><b>间隔复习 ${due.length ? `· ${due.length} 个待复习` : '已完成'}</b><span>${due.length ? '答错的词会优先回到队列' : '今天没有到期的复习项'}</span></div>
              ${due.length ? `<button class="btn sm soft" data-nav="#/review">开始</button>` : `<span class="check-dot done">${icon('check')}</span>`}
            </div>
            <div class="today-item">
              <div class="today-ico amber">${icon('headphones')}</div>
              <div class="today-main"><b>单词听写 · 10 题</b><span>${studied >= 10 ? `今天已完成 ${studied} 题` : '建议用纸笔写，再拍照批改'}</span></div>
              <button class="btn sm soft" data-nav="#/dictation">去听写</button>
            </div>
            <div class="today-item">
              <div class="today-ico purple">${icon('layers')}</div>
              <div class="today-main"><b>近义词辨析 · 5 题</b><span>把“重要”拆成影响、显著、必需、关键</span></div>
              <button class="btn sm soft" data-nav="#/synonyms">去辨析</button>
            </div>
            <div class="today-item">
              <div class="today-ico green">${icon('camera')}</div>
              <div class="today-main"><b>手写作业批改</b><span>${STATE.homework.length ? `已归档 ${STATE.homework.length} 份作业` : '还没有上传过作业'}</span></div>
              <button class="btn sm soft" data-nav="#/ocr">去批改</button>
            </div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><h3>优先复习</h3><a href="#/mistakes" class="small">全部错题 →</a></div>
        <div class="card-b">
          ${weak.length ? `<div class="stack" style="gap:9px">${weak.map(w => `
            <div class="row" style="gap:9px">
              <div class="today-ico amber" style="width:28px;height:28px;flex:0 0 28px;font-size:11px">${icon('alert')}</div>
              <div style="flex:1;min-width:0"><b class="en" style="font-size:13px">${esc(w.word)}</b><div class="tiny muted">${esc(w.meaning)}</div></div>
              ${speakBtn(w.word, { times: 1 })}
            </div>`).join('')}</div>` : `<div class="empty" style="padding:24px 8px">${icon('check')}<div class="empty-title">暂无高优先级错词</div><div class="tiny">练习中答错的单词会自动出现在这里</div></div>`}
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-h"><h3>最近作业</h3><a href="#/history" class="small">查看历史 →</a></div>
      ${recentHw.length ? `<div class="table-wrap" style="border:0;border-radius:0"><table class="table recent-table">
        <thead><tr><th>任务</th><th>完成时间</th><th class="num">正确率</th><th>状态</th><th></th></tr></thead>
        <tbody>${recentHw.map(h => `<tr>
          <td><b>${esc(h.title || '手写听写')}</b><div class="tiny muted mono">${esc(h.taskId || h.id)}</div></td>
          <td class="small muted">${fmtDate(h.createdAt, true)}</td>
          <td class="num"><b style="color:${h.report?.rate >= .8 ? 'var(--green)' : h.report?.rate >= .6 ? 'var(--amber)' : 'var(--red)'}">${h.report ? pct(h.report.rate) : '—'}</b></td>
          <td><span class="badge ${h.report?.rate >= .8 ? 'ok' : 'warn'}">${h.report?.rate >= .8 ? '表现良好' : '需要复习'}</span></td>
          <td style="text-align:right"><button class="btn sm ghost" data-nav="#/homework/${h.id}">查看</button></td>
        </tr>`).join('')}</tbody>
      </table></div>` : `<div class="empty" style="padding:26px">${icon('file')}<div class="empty-title">还没有批改记录</div><div class="small">生成一份听写卷，写完拍照上传即可开始</div><div style="margin-top:12px"><button class="btn sm" data-nav="#/ocr">打开手写批改</button></div></div>`}
    </div>`;
  }
};

/* ---------------- Vocabulary ---------------- */
let VOCAB = { q: '', cat: '全部', status: '全部', sort: 'default', limit: 24, tag: '' };

VIEWS.vocabulary = {
  title: '单词学习',
  render(params) {
    if (params && params.cat) VOCAB.cat = params.cat;
    const cats = ['全部', ...allCategories()];
    const filtered = filterWords();
    const shown = filtered.slice(0, VOCAB.limit);
    return `
    ${pageHead('单词学习', `共 ${visibleWords().length} 个词条${STATE.words.filter(isCognitiveWord).length ? `（另有 ${STATE.words.filter(isCognitiveWord).length} 个认知词未计入，可在设置中开启）` : ''}。按分类进入，或直接搜索英文、中文、词性或标签。`, `
      <button class="btn" data-nav="#/myvocab">${icon('library')} 个人词库</button>
      <button class="btn primary" data-nav="#/dictation">${icon('headphones')} 听写练习</button>`)}
    <div class="card pad" style="margin-bottom:16px">
      <div class="row wrap" style="gap:10px">
        <div class="search-wrap" style="flex:1;min-width:220px">
          ${icon('search')}<input class="input" id="vocab-search" placeholder="搜索英文、中文、词性或标签…" value="${esc(VOCAB.q)}">
        </div>
        <select class="select" id="vocab-status" style="width:auto">
          ${['全部', 'new', 'learning', 'shaky', 'basic', 'mastered'].map(s => `<option value="${s}" ${VOCAB.status === s ? 'selected' : ''}>${s === '全部' ? '全部掌握状态' : STATUS_LABEL[s]}</option>`).join('')}
        </select>
        <select class="select" id="vocab-sort" style="width:auto">
          <option value="default" ${VOCAB.sort === 'default' ? 'selected' : ''}>默认顺序</option>
          <option value="az" ${VOCAB.sort === 'az' ? 'selected' : ''}>A → Z</option>
          <option value="wrong" ${VOCAB.sort === 'wrong' ? 'selected' : ''}>错误最多</option>
          <option value="new" ${VOCAB.sort === 'new' ? 'selected' : ''}>最近添加</option>
        </select>
      </div>
      <div class="chip-row" style="margin-top:12px">
        ${cats.map(c => `<button class="chip ${VOCAB.cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}${c !== '全部' ? `<span style="opacity:.6;font-size:10px">${visibleWords().filter(w => (w.category || []).includes(c)).length}</span>` : ''}</button>`).join('')}
      </div>
    </div>
    <div class="row" style="justify-content:space-between;margin-bottom:10px">
      <span class="small muted">${filtered.length} 个结果${VOCAB.cat !== '全部' ? ` · ${VOCAB.cat}` : ''}</span>
      <div class="btn-row"><button class="btn sm ghost" id="vocab-reset">${icon('refresh')} 重置筛选</button></div>
    </div>
    ${filtered.length ? `<div class="grid g3">${shown.map(w => wordCard(w)).join('')}</div>
      ${filtered.length > shown.length ? `<div class="center" style="margin-top:18px"><button class="btn" id="vocab-more">显示更多（还有 ${filtered.length - shown.length} 个）</button></div>` : ''}`
      : emptyState('没有匹配的单词', '换个关键词，或重置分类筛选。', `<button class="btn" data-nav="#/myvocab">去个人词库添加</button>`)}
    `;
  },
  mount() {
    const rerender = () => renderRoute();
    const input = $('#vocab-search');
    if (input) {
      input.addEventListener('input', debounce(() => { VOCAB.q = input.value; VOCAB.limit = 24; rerender(); setTimeout(() => { const i = $('#vocab-search'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 220));
    }
    const st = $('#vocab-status'); if (st) st.addEventListener('change', () => { VOCAB.status = st.value; VOCAB.limit = 24; rerender(); });
    const so = $('#vocab-sort'); if (so) so.addEventListener('change', () => { VOCAB.sort = so.value; rerender(); });
    $$('[data-cat]').forEach(b => b.addEventListener('click', () => { VOCAB.cat = b.dataset.cat; VOCAB.limit = 24; rerender(); }));
    const more = $('#vocab-more'); if (more) more.addEventListener('click', () => { VOCAB.limit += 24; rerender(); });
    const reset = $('#vocab-reset'); if (reset) reset.addEventListener('click', () => { VOCAB = { q: '', cat: '全部', status: '全部', sort: 'default', limit: 24, tag: '' }; rerender(); });
  }
};

function filterWords() {
  const q = VOCAB.q.trim().toLowerCase();
  let list = visibleWords().filter(w => {
    if (VOCAB.cat !== '全部' && !(w.category || []).includes(VOCAB.cat)) return false;
    if (VOCAB.status !== '全部' && (w.status || 'new') !== VOCAB.status) return false;
    if (!q) return true;
    return [w.word, w.meaning, w.pos, (w.tags || []).join(' '), (w.category || []).join(' '), w.definition, (w.synonyms || []).join(' ')]
      .join(' ').toLowerCase().includes(q);
  });
  if (VOCAB.sort === 'az') list.sort((a, b) => a.word.localeCompare(b.word));
  if (VOCAB.sort === 'wrong') list.sort((a, b) => ((b.stats?.wrong || 0) - (a.stats?.wrong || 0)));
  if (VOCAB.sort === 'new') list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return list;
}

function wordCard(w) {
  const st = w.status || 'new';
  return `<article class="card card-hover" style="overflow:hidden">
    <div class="card-b" style="padding:16px">
      <div class="row" style="align-items:flex-start;gap:8px">
        <a href="#/word/${w.id}" style="flex:1;min-width:0;color:inherit;text-decoration:none">
          <div class="row" style="gap:7px;flex-wrap:wrap"><span class="en" style="font-size:21px;font-weight:720;letter-spacing:-.02em">${esc(w.word)}</span>${w.favorite ? `<span style="color:var(--amber)">${icon('star')}</span>` : ''}</div>
          <div class="small muted mono">${esc(w.phonetic || '')} <span class="pos">${esc(w.pos || '')}</span></div>
        </a>
        ${speakBtn(w.word)}
      </div>
      <div style="margin-top:9px;font-size:13px;color:var(--text-2);min-height:40px">${esc(w.meaning || '')}</div>
      <div class="row wrap" style="margin-top:10px;gap:6px">
        ${statusBadge(st)}
        ${(w.category || []).slice(0, 2).map(c => `<span class="badge">${esc(c)}</span>`).join('')}
      </div>
      <div class="row" style="margin-top:12px;padding-top:11px;border-top:1px solid var(--border)">
        <a href="#/word/${w.id}" class="small" style="flex:1">查看档案 ${icon('arrowRight')}</a>
        <button class="btn sm ghost" data-fav="${w.id}" title="收藏">${icon('star')}</button>
        <button class="btn sm ghost" data-quick-dictate="${w.id}" title="用这个词开始听写">${icon('headphones')}</button>
      </div>
    </div>
  </article>`;
}

/* ---------------- Word detail ---------------- */
VIEWS.word = {
  title: '单词档案',
  render(params) {
    const w = wordById(params.id);
    if (!w) return pageHead('找不到这个单词') + emptyState('词条不存在', '它可能已被删除。', `<button class="btn" data-nav="#/vocabulary">返回词表</button>`);
    const st = w.status || 'new';
    const stats = w.stats || { seen: 0, correct: 0, wrong: 0, streak: 0 };
    const groups = STATE.groups.filter(g => (g.members || []).some(m => m.word === w.word));
    const mistakes = STATE.mistakes.filter(m => m.type === 'word' && m.refId === w.id);
    const related = STATE.words.filter(x => x.id !== w.id && (x.category || []).some(c => (w.category || []).includes(c))).slice(0, 4);
    return `
    <div class="row" style="margin-bottom:12px"><a href="#/vocabulary" class="small row back-link" style="gap:4px">${icon('chevronLeft')} 返回词表</a></div>
    <div class="card pad" style="margin-bottom:16px">
      <div class="word-hero">
        <div class="word-main">
          <div class="row wrap" style="gap:10px;align-items:center">
            <h1 class="word-big">${esc(w.word)}</h1>
            ${speakBtn(w.word, { lang: 'us', times: 1, title: '播放美式发音' })}
            ${speakBtn(w.word, { lang: 'uk', times: 1, title: '播放英式发音' })}
          </div>
          <div class="row wrap" style="gap:10px;margin-top:6px">
            <span class="phonetic" data-speak="${esc(w.word)}" data-lang="us" title="点击播放">${esc(w.phonetic || '')}</span>
            <span class="pos">${esc(w.pos || '')}</span>
            ${statusBadge(st)}
            ${w.favorite ? `<span class="badge warn">${icon('star')} 已收藏</span>` : ''}
          </div>
          <div style="margin-top:14px;font-size:17px;font-weight:600">${esc(w.meaning || '')}</div>
          ${w.definition ? `<div class="small muted" style="margin-top:3px;font-family:var(--font-en)">${esc(w.definition)}</div>` : ''}
          ${(w.category || []).length ? `<div class="chip-row" style="margin-top:10px">${w.category.map(c => `<span class="chip static">${esc(c)}</span>`).join('')}</div>` : ''}
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;min-width:150px">
          <button class="btn ${w.favorite ? 'soft' : ''}" id="w-fav">${icon('star')} ${w.favorite ? '取消收藏' : '收藏'}</button>
          <select class="select" id="w-status" aria-label="掌握状态">
            ${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}" ${st === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
          <button class="btn" id="w-dictate">${icon('headphones')} 听写这个词</button>
        </div>
      </div>
      ${(w.tags || []).length ? `<div class="chip-row" style="margin-top:14px">${w.tags.map(t => `<span class="chip static">#${esc(t)}</span>`).join('')}</div>` : ''}
    </div>

    <div class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)">
      <div class="stack">
        <div class="card">
          <div class="card-h"><h3>释义与语境</h3></div>
          <div class="card-b">
            ${(w.senses || []).length ? `<div class="def-list">${w.senses.map((s, i) => `<div class="def-item"><div class="def-idx">${i + 1}</div><div><div style="font-weight:600">${esc(s.zh)}</div><div class="small muted">${esc(s.en)}</div></div></div>`).join('')}</div>` : `<p class="small muted" style="margin:0">该词条暂无细分义项。</p>`}
            ${(w.synonyms || []).length ? `<div class="hr"></div><div class="row wrap" style="gap:8px"><span class="small muted" style="width:74px">同义词</span>${w.synonyms.map(s => `<a class="chip" href="#/vocabulary" data-jump-word="${esc(s)}">${esc(s)}</a>`).join('')}</div>` : ''}
            ${(w.antonyms || []).length ? `<div class="row wrap" style="gap:8px;margin-top:8px"><span class="small muted" style="width:74px">反义词</span>${w.antonyms.map(s => `<span class="pill">${esc(s)}</span>`).join('')}</div>` : ''}
            ${groups.length ? `<div class="row wrap" style="gap:8px;margin-top:10px"><span class="small muted" style="width:74px">辨析</span>${groups.map(g => `<a class="badge purple" href="#/synonyms/${g.id}">${esc(g.title)}</a>`).join('')}</div>` : ''}
          </div>
        </div>

        ${w.aiContent ? `<div class="card" style="border-color:var(--purple-border,var(--border))">
          <div class="card-h"><h3>AI 补充</h3><span class="badge purple">AI 生成 · 需自行核对</span><span class="spacer"></span><button class="btn sm ghost" id="w-clear-ai">${icon('trash')} 清除</button></div>
          <div class="card-b stack" style="gap:9px">
            <div class="tiny muted">由 ${esc(w.aiContent.model || 'AI')} 生成，未覆盖教材原文与人工修改。${w.aiAdded ? '清除时只会移除 AI 新增的内容。' : ''}</div>
            ${w.aiContent.definition ? `<div class="small"><b>英文释义</b> ${esc(w.aiContent.definition)}</div>` : ''}
            ${w.aiContent.distinction ? `<div class="small"><b>辨析</b> ${esc(w.aiContent.distinction)}</div>` : ''}
            ${(w.aiContent.collocations || []).length ? `<div class="pill-list">${w.aiContent.collocations.map(x => `<span class="pill">${esc(x)}</span>`).join('')}</div>` : ''}
            ${(w.aiContent.examples || []).length ? `<div class="stack" style="gap:6px">${w.aiContent.examples.slice(0, 3).map(ex => `<div class="example"><div class="en">${esc(ex.en || '')}</div><div class="zh">${esc(ex.zh || '')}</div></div>`).join('')}</div>` : ''}
          </div>
        </div>` : ''}
        <div class="card">
          <div class="card-h"><h3>例句</h3><span class="small muted">点击喇叭单独播放</span></div>
          <div class="card-b stack" style="gap:10px">
            ${(w.examples || []).map(ex => `<div class="example">
              <div class="row" style="align-items:flex-start;gap:8px"><div style="flex:1"><div class="en">${highlightStem(ex.en, w.word)}</div><div class="zh">${esc(ex.zh)}</div></div>${speakBtn(ex.en, { times: 1, title: '播放例句' })}</div>
            </div>`).join('') || '<div class="small muted">暂无例句。</div>'}
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h3>搭配与用法</h3></div>
          <div class="card-b">
            ${(w.collocations || []).length ? `<div class="stack" style="gap:8px">${w.collocations.map(c => {
              const ph = STATE.phrases.find(p => p.phrase === c);
              return `<div class="row" style="gap:8px"><span class="badge info">搭配</span><span class="en" style="flex:1;font-weight:550">${esc(c)}</span>${ph ? `<button class="btn sm ghost" data-nav="#/collocations">查看词组</button>` : ''}</div>`;
            }).join('')}</div>` : '<div class="small muted">暂无搭配记录。</div>'}
            ${w.root ? `<div class="hr"></div><div><div class="section-title">词根与构词</div><div class="small">${esc(w.root)}</div></div>` : ''}
            ${(w.derivatives || []).length ? `<div style="margin-top:10px"><div class="section-title">派生词</div><div class="pill-list">${w.derivatives.map(d => `<span class="pill">${esc(d)}</span>`).join('')}</div></div>` : ''}
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h3>常见错误</h3></div>
          <div class="card-b stack" style="gap:9px">
            ${(w.errors || []).map(e => `<div class="row" style="align-items:flex-start;gap:8px"><span style="color:var(--red);margin-top:2px">${icon('alert')}</span><div class="small">${esc(e)}</div></div>`).join('') || '<div class="small muted">暂无记录。</div>'}
          </div>
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-h"><h3>掌握情况</h3></div>
          <div class="card-b">
            <div class="row" style="gap:16px">
              <div class="ring" style="--v:${stats.seen ? Math.round(stats.correct / Math.max(1, stats.seen) * 100) : 0}"><span>${stats.seen ? pct(stats.correct / stats.seen) : '—'}</span></div>
              <div class="small" style="line-height:1.9">
                练习 <b>${stats.seen || 0}</b> 次<br>答对 <b style="color:var(--green)">${stats.correct || 0}</b> · 答错 <b style="color:var(--red)">${stats.wrong || 0}</b><br>连续答对 <b>${stats.streak || 0}</b> 次
              </div>
            </div>
            ${mistakes.length ? `<div class="hr"></div><div class="small"><b style="color:var(--red)">错题记录</b>${mistakes.map(m => `<div style="margin-top:6px">${esc(m.prompt || '')} → 应填 <b class="en">${esc(m.answer)}</b><div class="tiny muted">错 ${m.wrongCount} 次 · 最近 ${fmtRelative(m.lastAt)}</div></div>`).join('')}</div>` : ''}
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h3>我的笔记</h3><span class="tiny muted" id="note-state">${w.note ? '已保存' : '未填写'}</span></div>
          <div class="card-b">
            <textarea class="textarea" id="w-note" placeholder="记下自己的记忆法、易错点或造句…">${esc(w.note || '')}</textarea>
            <div class="row" style="margin-top:8px"><input class="input sm" id="w-tags" placeholder="标签，用逗号分隔" value="${esc((w.tags || []).join(', '))}"><button class="btn sm primary" id="w-save">保存</button></div>
          </div>
        </div>

        ${(w.sources || []).length ? `<div class="card">
          <div class="card-h"><h3>教材来源</h3><span class="badge purple">${w.sources.length} 处</span></div>
          <div class="card-b stack" style="gap:9px">
            ${w.sources.map(sc => `<a href="#/textbooks/${sc.bookId}?tab=proofread" style="color:inherit;text-decoration:none;display:block">
              <div class="row"><div style="flex:1;min-width:0"><b style="font-size:12.5px">${esc(sc.bookTitle || '教材')}</b><div class="tiny muted">${esc(sc.lessonTitle || sc.partTitle || '未归属课程')} · 原书顺序 ${sc.order || '—'}</div><div class="tiny muted">PDF 第 ${sc.pageNo || '—'} 页${sc.printedPage ? ` · 书页 ${sc.printedPage}` : ''}</div>${sc.meaning && sc.meaning !== w.meaning ? `<div class="tiny" style="margin-top:2px">本书释义：${esc(sc.meaning)}</div>` : ''}</div>${icon('chevronRight')}</div>
            </a>`).join('')}
          </div>
        </div>` : ''}
        <div class="card">
          <div class="card-h"><h3>相近词条</h3></div>
          <div class="card-b stack" style="gap:10px">
            ${related.map(x => `<a href="#/word/${x.id}" style="color:inherit;text-decoration:none" class="row"><div style="flex:1"><b class="en" style="font-size:13.5px">${esc(x.word)}</b><div class="tiny muted">${esc(x.meaning)}</div></div>${statusBadge(x.status || 'new')}</a>`).join('') || '<div class="small muted">暂无。</div>'}
          </div>
        </div>
      </div>
    </div>`;
  },
  mount(params) {
    const w = wordById(params.id); if (!w) return;
    const fav = $('#w-fav');
    if (fav) fav.addEventListener('click', async () => {
      w.favorite = !w.favorite; await DB.put('words', w);
      toast(w.favorite ? '已收藏' : '已取消收藏', 'ok'); renderRoute();
    });
    const sel = $('#w-status');
    if (sel) sel.addEventListener('change', async () => {
      w.status = sel.value; await DB.put('words', w); toast('掌握状态已更新', 'ok');
    });
    const save = $('#w-save');
    if (save) save.addEventListener('click', async () => {
      w.note = $('#w-note').value.trim();
      w.tags = $('#w-tags').value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
      await DB.put('words', w); $('#note-state').textContent = '已保存'; toast('笔记与标签已保存', 'ok');
    });
    $('#w-clear-ai')?.addEventListener('click', async () => {
      if (!await confirmDialog('清除这个单词的 AI 补充？教材原文与人工修改不会受影响。', { okText: '清除' })) return;
      await clearWordAi(w); toast('已清除 AI 补充', 'ok'); renderRoute();
    });
    const dic = $('#w-dictate');
    if (dic) dic.addEventListener('click', () => {
      sessionStorage.setItem('evlab.dictate.words', JSON.stringify([w.id]));
      sessionStorage.setItem('evlab.dictate.force', '1');
      location.hash = '#/dictation';
    });
    $$('[data-jump-word]').forEach(a => a.addEventListener('click', (e) => {
      const target = STATE.words.find(x => x.word.toLowerCase() === a.dataset.jumpWord.toLowerCase());
      if (target) { e.preventDefault(); location.hash = '#/word/' + target.id; }
    }));
  }
};
