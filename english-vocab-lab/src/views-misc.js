/* ============================================================
   学习统计 / 设置 / 数据备份
   ============================================================ */

/* 设置页的临时 UI 状态：模型列表拉取结果与提示文案。
 * 放在模块级，避免 renderRoute() 后刚拉到的列表消失。 */
const MISC_UI = { geminiModels: null, geminiMsg: '', geminiSuggestion: '' };

function donutStyle(parts) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1;
  let acc = 0;
  const stops = parts.map(p => {
    const from = acc / total * 100, to = (acc + p.value) / total * 100;
    acc += p.value;
    return `${p.color} ${from}% ${to}%`;
  });
  return `conic-gradient(${stops.join(',')})`;
}

function lineChart(points, { height = 170, color = 'var(--accent)' } = {}) {
  const w = 620, h = height, pad = { l: 30, r: 12, t: 14, b: 26 };
  const max = Math.max(1, ...points.map(p => p.value));
  const stepX = (w - pad.l - pad.r) / Math.max(1, points.length - 1);
  const xy = points.map((p, i) => [pad.l + i * stepX, h - pad.b - (p.value / max) * (h - pad.t - pad.b)]);
  const line = xy.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
  const area = line + ` L${xy[xy.length - 1][0].toFixed(1)} ${h - pad.b} L${pad.l} ${h - pad.b} Z`;
  const grid = [0, .25, .5, .75, 1].map(f => `<line x1="${pad.l}" y1="${(h - pad.b - f * (h - pad.t - pad.b)).toFixed(1)}" x2="${w - pad.r}" y2="${(h - pad.b - f * (h - pad.t - pad.b)).toFixed(1)}" stroke="var(--border)" stroke-width="1" stroke-dasharray="${f === 0 ? '0' : '3 4'}"/>`).join('');
  const labels = points.map((p, i) => i % Math.ceil(points.length / 7) === 0 ? `<text x="${xy[i][0].toFixed(1)}" y="${h - 7}" text-anchor="middle" font-size="9" fill="var(--muted)">${esc(p.label)}</text>` : '').join('');
  const dots = xy.map(([x, y], i) => points[i].value ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="${color}" stroke="var(--surface)" stroke-width="1.5"/>` : '').join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:${height}px;overflow:visible">
    ${grid}<path d="${area}" fill="${color}" opacity=".08"></path><path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>${dots}${labels}
  </svg>`;
}

VIEWS.analytics = {
  title: '学习统计',
  render() {
    const t = SRS.todayCorrect();
    const counts = statusCounts();
    const learned = visibleWords().filter(w => (w.status || 'new') !== 'new').length;
    const hiddenCog = STATE.words.length - visibleWords().length;
    const totalSessions = STATE.sessions.length;
    const dictations = STATE.sessions.filter(s => s.kind === 'dictation').length;
    const minutes = studyMinutes();
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const key = dateKeyOffset(-i);
      const ss = STATE.sessions.filter(s => todayKey(s.at) === key);
      days.push({ label: key.slice(5), value: ss.reduce((n, s) => n + (s.count || 0), 0) });
    }
    const catStats = allCategories().map(c => {
      const ws = visibleWords().filter(w => (w.category || []).includes(c));
      const done = ws.filter(w => ['basic', 'mastered'].includes(w.status)).length;
      return { name: c, total: ws.length, done, pct: ws.length ? done / ws.length : 0 };
    }).filter(x => x.total).sort((a, b) => b.total - a.total);
    const kindNames = { dictation: '听写', exercise: '综合练习', review: '复习', synonym: '辨析', phrase: '词组', cloze: '例句挖空', sentence: '句子', ocr: '手写批改', 'ocr-grade': '手写批改' };
    const kindMap = {};
    STATE.sessions.forEach(s => { kindMap[s.kind] = kindMap[s.kind] || { count: 0, correct: 0 }; kindMap[s.kind].count += s.count || 0; kindMap[s.kind].correct += s.correct || 0; });
    const kinds = Object.entries(kindMap).sort((a, b) => b[1].count - a[1].count);
    const forecast = [];
    for (let i = 0; i < 7; i++) {
      const key = dateKeyOffset(i);
      forecast.push({ day: i === 0 ? '今天' : i === 1 ? '明天' : `${i} 天后`, count: STATE.mistakes.filter(m => m.dueAt && todayKey(m.dueAt) === key).length });
    }
    const heat = [];
    for (let i = 34; i >= 0; i--) {
      const key = dateKeyOffset(-i);
      const c = STATE.sessions.filter(s => todayKey(s.at) === key).reduce((n, s) => n + (s.count || 0), 0);
      heat.push({ key, c, lvl: c === 0 ? 0 : c < 5 ? 1 : c < 12 ? 2 : c < 25 ? 3 : 4 });
    }
    const goal = SETTINGS.dailyGoal || 20;
    const statusParts = [
      { label: '未学习', value: counts.new, color: 'var(--border-strong)' },
      { label: '学习中', value: counts.learning, color: 'var(--accent)' },
      { label: '尚未掌握', value: counts.shaky, color: 'var(--red)' },
      { label: '基本掌握', value: counts.basic, color: 'var(--amber)' },
      { label: '已掌握', value: counts.mastered, color: 'var(--green)' }
    ];
    return `
    ${pageHead('学习统计', '数据来自本机 IndexedDB 中的真实答题记录。刷新、重启浏览器都不会丢失。', `<button class="btn" id="an-export">${icon('download')} 导出数据</button>`)}
    <div class="grid g4" style="margin-bottom:16px">
      ${statCard('累计学习单词', learned, `词库共 ${visibleWords().length} 个${hiddenCog ? ` · 认知词 ${hiddenCog} 未计入` : ''}`, { icon: 'bookOpen' })}
      ${statCard('今日学习', t.total, `目标 ${goal} 个 · ${pct(Math.min(1, t.total / goal))}`, { icon: 'target', accent: true })}
      ${statCard('今日正确率', t.total ? pct(t.rate) : '—', `${t.correct} / ${t.total} 题`, { icon: 'check' })}
      ${statCard('连续学习', computeStreak() + ' 天', `累计 ${minutes} 分钟`, { icon: 'flame' })}
    </div>
    <div class="grid" style="grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);margin-bottom:16px">
      <div class="card chart-card">
        <div class="row" style="margin-bottom:6px"><h3 style="flex:1">近 14 天练习量</h3><div class="chart-legend"><span><i style="background:var(--accent)"></i>完成题数</span></div></div>
        ${lineChart(days)}
      </div>
      <div class="card chart-card">
        <h3>掌握状态分布</h3>
        <div class="row" style="gap:18px;margin-top:14px;align-items:center">
          <div style="width:120px;height:120px;border-radius:50%;background:${donutStyle(statusParts)};position:relative;flex:0 0 120px">
            <div style="position:absolute;inset:18px;border-radius:50%;background:var(--surface);display:grid;place-items:center;text-align:center"><div><div style="font-size:20px;font-weight:720">${visibleWords().length}</div><div class="tiny muted">词条</div></div></div>
          </div>
          <div style="flex:1;min-width:0">
            ${statusParts.map(p => `<div class="row" style="gap:7px;padding:3px 0;font-size:12px"><i style="width:8px;height:8px;border-radius:3px;background:${p.color};display:inline-block"></i><span style="flex:1">${p.label}</span><b>${p.value}</b></div>`).join('')}
          </div>
        </div>
        <div class="hr"></div>
        <div class="small muted">掌握状态由答题表现自动更新：连续答对 2 次为“基本掌握”，4 次且间隔 ≥14 天为“已掌握”。</div>
      </div>
    </div>

    <div class="grid g2" style="margin-bottom:16px">
      <div class="card chart-card">
        <h3>分类掌握程度</h3>
        <div class="small muted" style="margin:3px 0 10px">按词条分类统计“基本掌握 + 已掌握”的比例。</div>
        <div class="stack" style="gap:3px">
          ${catStats.slice(0, 9).map(c => `<div class="bar-row"><span class="nowrap" style="overflow:hidden;text-overflow:ellipsis">${esc(c.name)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round(c.pct * 100)}%"></div></div><span class="small muted" style="text-align:right">${Math.round(c.pct * 100)}%</span></div>`).join('') || '<div class="small muted">暂无分类数据</div>'}
        </div>
      </div>
      <div class="card chart-card">
        <h3>练习类型分布</h3>
        <div class="small muted" style="margin:3px 0 10px">包含听写、练习、复习与 OCR 批改。</div>
        ${kinds.length ? `<div class="stack" style="gap:9px">${kinds.map(([k, v]) => `<div>
          <div class="row" style="justify-content:space-between;font-size:12px"><span>${esc(kindNames[k] || k)}</span><span class="muted">${v.count} 题 · 正确率 ${v.count ? pct(v.correct / v.count) : '—'}</span></div>
          <div class="bar-track" style="margin-top:4px"><div class="bar-fill" style="width:${Math.round(v.count / Math.max(1, kinds[0][1].count) * 100)}%;background:${k === 'dictation' ? 'var(--accent)' : k === 'review' ? 'var(--purple)' : 'var(--green)'}"></div></div>
        </div>`).join('')}</div>` : '<div class="small muted">还没有练习记录。</div>'}
      </div>
    </div>

    <div class="grid g2" style="margin-bottom:16px">
      <div class="card chart-card">
        <h3>未来 7 天复习量</h3>
        <div class="small muted" style="margin:3px 0 10px">间隔复习预计到期项目。</div>
        <div class="row" style="align-items:flex-end;gap:8px;height:120px;padding-top:10px">
          ${forecast.map(f => `<div style="flex:1;text-align:center;display:flex;flex-direction:column;justify-content:flex-end;height:100%">
            <div style="font-size:11px;color:var(--muted)">${f.count || ''}</div>
            <div style="height:${Math.max(3, f.count / Math.max(1, ...forecast.map(x => x.count)) * 78)}px;background:${f.count ? 'var(--accent)' : 'var(--surface-3)'};border-radius:4px 4px 2px 2px;margin-top:3px"></div>
            <div class="tiny muted" style="margin-top:4px">${f.day}</div>
          </div>`).join('')}
        </div>
      </div>
      <div class="card chart-card">
        <h3>近 5 周学习热力</h3>
        <div class="small muted" style="margin:3px 0 10px">颜色越深，完成题量越多。</div>
        <div class="heatmap">${heat.map(h => `<div class="heat l${h.lvl}" title="${h.key} · ${h.c} 题"></div>`).join('')}</div>
        <div class="row" style="justify-content:flex-end;gap:5px;margin-top:8px"><span class="tiny muted">少</span>${[0, 1, 2, 3, 4].map(l => `<span class="heat l${l}" style="width:11px;height:11px"></span>`).join('')}<span class="tiny muted">多</span></div>
      </div>
    </div>

    <div class="card">
      <div class="card-h"><h3>明细</h3></div>
      <div class="table-wrap" style="border:0">
        <table class="table"><tbody>
          <tr><td class="muted">总听写次数</td><td><b>${dictations}</b> 组</td><td class="muted">总练习场次</td><td><b>${totalSessions}</b> 次</td></tr>
          <tr><td class="muted">已掌握单词</td><td><b>${counts.mastered}</b> 个</td><td class="muted">待复习单词</td><td><b>${SRS.due().length}</b> 个</td></tr>
          <tr><td class="muted">错题数量</td><td><b>${STATE.mistakes.length}</b> 个</td><td class="muted">累计学习时长</td><td><b>${minutes}</b> 分钟</td></tr>
          <tr><td class="muted">归档作业</td><td><b>${STATE.homework.length}</b> 份</td><td class="muted">每日目标</td><td><b>${goal}</b> 题 <a class="small" href="#/settings">调整</a></td></tr>
        </tbody></table>
      </div>
    </div>`;
  },
  mount() { $('#an-export')?.addEventListener('click', () => exportBackup(false)); }
};

/* ---------------- Settings ---------------- */
VIEWS.settings = {
  title: '设置',
  render() {
    const s = SETTINGS;
    const voices = Speech.voices.filter(v => /^en/i.test(v.lang || ''));
    const st = {};
    /* 设置页与 OCR 工作台必须读同一份引擎清单，否则会出现「工作台能选、设置页选不到」 */
    const sfViaProxy = !!s.siliconflowProxyUrl;
    const keyKinds = [
      KeyStore.get('gemini') ? 'Gemini' : '',
      KeyStore.get('siliconflow') ? '硅基流动' : '',
      KeyStore.get('ocrspace') ? 'OCR.space' : ''
    ].filter(Boolean);
    const cloudReady = keyKinds.length > 0 || sfViaProxy;
    const readyLabel = keyKinds.length ? '有会话密钥' : (sfViaProxy ? '经本地代理' : '未配置密钥');
    return `
    ${pageHead('设置', '发音、学习目标、OCR 服务与数据管理。API Key 默认只存在于本次浏览器会话。')}
    <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start">
      <div class="stack">
        <div class="card">
          <div class="card-h"><h3>外观</h3></div>
          <div class="card-b stack" style="gap:14px">
            <div class="row"><div style="flex:1"><b class="small">主题</b><div class="hint">浅色为默认，深色适合夜间。</div></div>
              <div class="segmented"><button data-theme-set="light" class="${s.theme !== 'dark' ? 'active' : ''}">浅色</button><button data-theme-set="dark" class="${s.theme === 'dark' ? 'active' : ''}">深色</button></div>
            </div>
            <div class="hr" style="margin:2px 0"></div>
            <div class="row"><div style="flex:1"><b class="small">显示音标</b><div class="hint">在词卡与听写提示中显示 IPA。</div></div><label class="switch"><input type="checkbox" id="set-phonetic" ${s.showPhonetic ? 'checked' : ''}><span></span></label></div>
            <div class="row"><div style="flex:1"><b class="small">学习范围包含认知词</b><div class="hint">默认排除 Part IV 认知词汇；开启后首页、单词学习、复习与听写都会包含它们。</div></div><label class="switch"><input type="checkbox" id="set-cognitive" ${s.includeCognitive ? 'checked' : ''}><span></span></label></div>
            <div class="row"><div style="flex:1"><b class="small">侧边栏折叠</b><div class="hint">折叠后只显示图标，桌面端可用。</div></div><label class="switch"><input type="checkbox" id="set-collapse" ${s.sidebarCollapsed ? 'checked' : ''}><span></span></label></div>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h3>学习目标与听写</h3></div>
          <div class="card-b">
            <div class="form-grid">
              <div class="field"><label>每日目标（题）</label><input class="input" type="number" min="5" max="200" id="set-goal" value="${esc(s.dailyGoal)}"></div>
              <div class="field"><label>默认口音</label><select class="select" id="set-accent"><option value="us" ${s.accent === 'us' ? 'selected' : ''}>美式 (en-US)</option><option value="uk" ${s.accent === 'uk' ? 'selected' : ''}>英式 (en-GB)</option></select></div>
              <div class="field"><label>默认语速</label><select class="select" id="set-rate">${Array.from(new Set([0.6, 0.8, 1.0, 1.2, +s.rate])).sort((a,b)=>a-b).map(r => `<option value="${r}" ${+s.rate === r ? 'selected' : ''}>${r.toFixed(1)}×</option>`).join('')}</select></div>
              <div class="field"><label>默认播放次数</label><select class="select" id="set-repeat">${[1, 2, 3].map(n => `<option value="${n}" ${+s.repeat === n ? 'selected' : ''}>${n} 次</option>`).join('')}</select></div>
            </div>
            <label class="check" style="margin-top:12px"><input type="checkbox" id="set-autonext" ${s.autoNext ? 'checked' : ''}><span>答对后自动进入下一题（答错时停留，便于看解析）</span></label>
            <div class="row" style="margin-top:14px"><button class="btn" id="set-save-goal">${icon('check')} 保存学习设置</button></div>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h3>语音</h3><span class="badge ${voices.length ? 'ok' : 'bad'}">${voices.length ? voices.length + ' 个英语语音' : '未检测到英语语音'}</span></div>
          <div class="card-b">
            ${voices.length ? `
              <div class="form-grid">
                <div class="field"><label>美式语音（en-US）</label><select class="select" id="set-voice-us"><option value="">自动选择</option>${voices.filter(v => /US|en-US/i.test((v.lang || '') + v.name)).map(v => `<option value="${esc(v.voiceURI)}" ${s.voiceUS === v.voiceURI ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></div>
                <div class="field"><label>英式语音（en-GB）</label><select class="select" id="set-voice-uk"><option value="">自动选择</option>${voices.filter(v => /GB|en-GB/i.test((v.lang || '') + v.name)).map(v => `<option value="${esc(v.voiceURI)}" ${s.voiceUK === v.voiceURI ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></div>
              </div>
              <div class="row" style="margin-top:10px"><button class="btn" id="voice-test-us">${icon('volume')} 测试美式</button><button class="btn" id="voice-test-uk">${icon('volume')} 测试英式</button><span class="spacer"></span><button class="btn primary" id="voice-save">保存语音</button></div>
              <div class="hint" style="margin-top:8px">语音列表来自操作系统。若缺少英式语音，可安装系统语音包；页面会回退到任意英语语音。</div>`
              : `<div class="small muted">浏览器没有返回语音列表。请确认使用 Chrome / Edge / Safari，并在系统设置中安装英语语音包。发音按钮仍然会尝试调用默认语音。</div><button class="btn sm" id="voice-reload" style="margin-top:10px">${icon('refresh')} 重新检测</button>`}
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h3>数据管理</h3></div>
          <div class="card-b stack" style="gap:12px">
            <div class="row wrap"><button class="btn" id="data-export">${icon('download')} 导出数据备份（JSON）</button><button class="btn" id="data-export-full">${icon('download')} 含教材原图</button><button class="btn" id="data-import">${icon('upload')} 导入备份</button></div>
            <div class="row wrap"><button class="btn primary" id="data-archive">${icon('download')} 完整教材归档（含原始 PDF）</button></div>
            <div class="hint">JSON 备份不含原始扫描 PDF，也不含整页渲染图（勾选“含教材原图”时才含后者）。完整教材归档是 ZIP：原始 PDF 放在 original/ 下，backup.json 保存目录、识别结果、人工校对、原书顺序、Lesson、学习进度、错题与作业关联。恢复 JSON 后如需继续整页 OCR，要重新导入原 PDF。</div>
            <div class="row wrap"><button class="btn" id="data-csv">${icon('download')} 导出词库 CSV</button><button class="btn" id="data-json">${icon('download')} 导出词库 JSON</button></div>
            <div class="hr" style="margin:2px 0"></div>
            <div class="row wrap"><button class="btn" id="data-default">${icon('refresh')} 恢复默认词库</button><button class="btn" id="data-clear-progress">清除学习记录</button><button class="btn danger" id="data-clear-all">${icon('trash')} 清除全部数据</button></div>
            <div class="hint" id="storage-info">正在读取存储占用…</div>
            <input type="file" id="data-file" accept=".json,application/json" hidden>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h3>键盘快捷键</h3></div>
          <div class="card-b">
            <div class="stack" style="gap:8px;font-size:12.5px">
              <div class="row"><span class="kbd">Enter</span><span>提交当前答案</span></div>
              <div class="row"><span class="kbd">Space</span><span>播放发音（输入框聚焦时不触发）</span></div>
              <div class="row"><span class="kbd">←</span><span class="kbd">→</span><span>切换听写题目，不影响输入</span></div>
              <div class="row"><span class="kbd">Esc</span><span>关闭弹窗 / 取消操作</span></div>
              <div class="row"><span class="kbd">1</span><span class="kbd">2</span><span class="kbd">3</span><span class="kbd">4</span><span>选择题选项</span></div>
            </div>
          </div>
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-h"><h3>OCR 服务</h3><span class="badge ${cloudReady ? 'ok' : 'muted'}">${readyLabel}</span></div>
          <div class="card-b">
            <div class="field"><label>默认识别方式</label><select class="select" id="set-ocr-provider">
              ${[['gemini', 'Gemini 视觉识别'], ['siliconflow', '硅基流动视觉（国内 · OpenAI 兼容）'], ['paddle', 'PaddleOCR 本地服务'], ['space', 'OCR.space 免费 API'], ['bridge', '外部网页桥接'], ['manual', '纯手动录入']].map(([v, l]) => `<option value="${v}" ${s.ocrProvider === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select></div>
            <div class="form-grid" style="margin-top:12px">
              <div class="field"><label>Gemini 模型</label>
                <div class="row wrap" style="gap:6px"><input class="input" id="set-gemini-model" value="${esc(s.geminiModel)}" style="flex:1;min-width:150px"><button class="btn sm ghost" id="gm-models-load">拉取可用模型</button></div>
                ${MISC_UI.geminiModels ? `<div class="stack" style="gap:6px;margin-top:8px">
                  <select class="select" id="gm-model-select" style="width:100%">${MISC_UI.geminiModels.map(m => `<option value="${esc(m.id)}" ${s.geminiModel === m.id ? 'selected' : ''}>${esc(m.id)}${m.vision ? ' · 视觉候选' : ''}</option>`).join('')}</select>
                  <div class="row wrap" style="gap:6px"><button class="btn sm" id="gm-model-apply">应用所选</button><button class="btn sm ghost" id="gm-model-test">真实图片测试</button></div>
                </div>
                <div class="tiny muted" style="margin-top:4px">${MISC_UI.geminiModels.length} 个可调用生成模型（已排除 TTS / Live / 嵌入 / 图像生成）。列表只能证明模型存在，能否看图必须做图片测试。</div>` : ''}
                <div class="hint" id="gm-model-msg">${esc(MISC_UI.geminiMsg)}${MISC_UI.geminiSuggestion ? `　<button class="btn sm" id="gm-use-suggest" data-model="${esc(MISC_UI.geminiSuggestion)}">改用 ${esc(MISC_UI.geminiSuggestion)} 并保存</button>` : ''}</div>
              </div>
              <div class="field"><label>Gemini API 地址</label><input class="input" id="set-gemini-endpoint" value="${esc(s.geminiEndpoint)}"></div>
              <div class="field full"><label>PaddleOCR 本地地址</label><input class="input" id="set-paddle-url" value="${esc(s.paddleUrl)}"></div>
            </div>
            <div class="hint" style="margin-top:8px">硅基流动的端点、视觉模型与本地代理在 <a href="#/ocr">OCR 工作台</a> 配置（模型需从真实列表选择或手填）。当前：模型 <b>${esc(s.siliconflowModel || '未选择')}</b> · 代理 <b>${esc(s.siliconflowProxyUrl || '未使用，直连')}</b>。</div>
            <div class="row" style="margin-top:12px"><div style="flex:1"><b class="small">允许上传图片到云端</b><div class="hint">关闭后 Gemini / 硅基流动 / OCR.space 会被阻止，只可使用本地或手动方式。</div></div><label class="switch"><input type="checkbox" id="set-cloud" ${s.allowCloudUpload ? 'checked' : ''}><span></span></label></div>
            <div class="hr"></div>
            <div class="row wrap" style="gap:8px"><button class="btn primary" id="ocr-settings-save">保存 OCR 设置</button><button class="btn" id="ocr-key-manage">${icon('keyboard')} 管理会话密钥</button><button class="btn" id="ocr-gemini-test">${icon('sparkles')} 测试 Gemini 连接</button></div>
            <div id="ocr-gemini-test-msg" class="small" style="margin-top:8px"></div>
            <div class="hr"></div>
            <div class="row wrap" style="gap:14px;align-items:end">
              <div><div class="small muted">今日真实调用（Gemini + 硅基流动）</div><b id="ocr-usage-requests">—</b> 次 · <b id="ocr-usage-tokens">—</b> tokens<div class="tiny muted" id="ocr-usage-breakdown"></div></div>
              <div class="field" style="margin:0"><label>单价 / 百万 token（自行核对官方价格）</label><input class="input" id="ocr-price" type="number" step="0.01" min="0" placeholder="例如 0.30" style="width:170px"></div>
              <div class="field" style="margin:0"><label>剩余待处理页数</label><input class="input" id="ocr-remaining" type="number" min="1" value="424" style="width:110px"></div>
              <button class="btn sm" id="ocr-estimate">估算整本成本</button>
            </div>
            <div id="ocr-estimate-msg" class="small" style="margin-top:8px"></div>
            <div class="hint" style="margin-top:6px">调用量与 token 数来自服务端 usageMetadata，用于成本估算；与识别准确率无关，不能当作准确率。密钥不会写入 LocalStorage、导出的 HTML 或备份，关闭标签页后自动清除。</div>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h3>识别提示词</h3></div>
          <div class="card-b">
            <textarea class="textarea" id="set-prompt" style="min-height:170px;font-family:var(--mono);font-size:11.5px">${esc(s.handwritingPrompt)}</textarea>
            <div class="row" style="margin-top:8px"><button class="btn sm" id="set-prompt-save">保存提示词</button><button class="btn sm ghost" id="set-prompt-reset">恢复默认</button></div>
            <div class="hint" style="margin-top:6px">提示词要求模型忠实保留原始书写，不纠正拼写，输出结构化 JSON。</div>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h3>当前配置状态</h3></div>
          <div class="card-b">
            <div class="stack" style="gap:9px;font-size:12.5px">
              <div class="row"><span class="badge ${KeyStore.get('gemini') ? 'ok' : 'muted'}">${KeyStore.get('gemini') ? '已填写' : '未填写'}</span><span>Gemini API Key</span><span class="spacer"></span><button class="btn sm ghost" data-clear-key="gemini">清除</button></div>
              <div class="row"><span class="badge ${KeyStore.get('ocrspace') ? 'ok' : 'muted'}">${KeyStore.get('ocrspace') ? '已填写' : '未填写'}</span><span>OCR.space API Key</span><span class="spacer"></span><button class="btn sm ghost" data-clear-key="ocrspace">清除</button></div>
              <div class="row"><span class="badge ${KeyStore.get('siliconflow') ? 'ok' : (sfViaProxy ? 'info' : 'muted')}">${KeyStore.get('siliconflow') ? '已填写' : (sfViaProxy ? '经代理' : '未填写')}</span><span>硅基流动 API Key</span><span class="spacer"></span>${KeyStore.get('siliconflow') ? '<button class="btn sm ghost" data-clear-key="siliconflow">清除</button>' : `<a class="btn sm ghost" href="#/ocr">去配置</a>`}</div>
              <div class="row"><span class="badge">${keyKinds.length ? '会话存储' : (sfViaProxy ? '本机环境变量' : '—')}</span><span>密钥保存位置</span></div>
              <div class="row"><span class="badge ${'indexedDB' in window ? 'ok' : 'warn'}">${'indexedDB' in window ? '可用' : '不可用，已降级'}</span><span>IndexedDB</span></div>
              <div class="row"><span class="badge ${'speechSynthesis' in window ? 'ok' : 'bad'}">${'speechSynthesis' in window ? '支持' : '不支持'}</span><span>语音合成</span></div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-h"><h3>使用说明与边界</h3></div>
          <div class="card-b small" style="line-height:1.8;color:var(--text-2)">
            <p><b>单文件能力：</b>词库、听写、判分、错题、复习、统计、图片预处理与归档全部在本机完成，不需要服务器。</p>
            <p><b>需要外部服务：</b>Gemini、硅基流动、OCR.space 需要你自己的 API Key 与网络（硅基流动可改走本机代理，Key 只放本机环境变量）；PaddleOCR 需要另起本地 Python 服务；PDF 解析首次需要联网加载 pdf.js。没有配置时会给出明确提示与手动录入通道。</p>
            <p><b>不会假装：</b>浏览器无法读取其他网站页面内容，外部桥接只能复制粘贴；AI 返回的低置信度内容不会被自动猜成正确答案。</p>
            <p class="muted tiny" style="margin-bottom:0">分类名称仅作为学习入口，不代表官方考试词表收录。示例词条为教学用途，音标以英式为主。</p>
          </div>
        </div>
      </div>
    </div>`;
  },
  mount() {
    $$('[data-theme-set]').forEach(b => b.addEventListener('click', () => { saveSettings({ theme: b.dataset.themeSet }); renderRoute(); }));
    $('#set-phonetic')?.addEventListener('change', e => saveSettings({ showPhonetic: e.target.checked }));
    $('#set-cognitive')?.addEventListener('change', e => saveSettings({ includeCognitive: e.target.checked }));
    $('#set-collapse')?.addEventListener('change', e => { saveSettings({ sidebarCollapsed: e.target.checked }); applySidebar(); });
    $('#set-save-goal')?.addEventListener('click', () => {
      saveSettings({
        dailyGoal: clamp(parseInt($('#set-goal').value, 10) || 20, 5, 200),
        accent: $('#set-accent').value,
        rate: +$('#set-rate').value,
        repeat: +$('#set-repeat').value,
        autoNext: $('#set-autonext').checked
      });
      toast('学习设置已保存', 'ok'); renderRoute();
    });
    $('#voice-save')?.addEventListener('click', () => {
      saveSettings({ voiceUS: $('#set-voice-us')?.value || '', voiceUK: $('#set-voice-uk')?.value || '' });
      toast('语音设置已保存', 'ok');
    });
    $('#voice-test-us')?.addEventListener('click', () => Speech.playWord('The quick brown fox jumps over the lazy dog.', { lang: 'us', rate: 0.9 }));
    $('#voice-test-uk')?.addEventListener('click', () => Speech.playWord('The quick brown fox jumps over the lazy dog.', { lang: 'uk', rate: 0.9 }));
    $('#voice-reload')?.addEventListener('click', async () => { await Speech.init(); toast(Speech.voices.length ? `检测到 ${Speech.voices.length} 个语音` : '仍未检测到语音，请检查系统语音包', Speech.voices.length ? 'ok' : 'bad'); renderRoute(); });

    $('#ocr-settings-save')?.addEventListener('click', () => {
      saveSettings({
        ocrProvider: $('#set-ocr-provider').value,
        geminiModel: $('#set-gemini-model').value.trim(),
        geminiEndpoint: $('#set-gemini-endpoint').value.trim(),
        paddleUrl: $('#set-paddle-url').value.trim(),
        allowCloudUpload: $('#set-cloud').checked
      });
      if (OCRV.stage === 'setup') OCRV.provider = SETTINGS.ocrProvider;
      toast('OCR 设置已保存', 'ok');
    });
    $('#ocr-key-manage')?.addEventListener('click', openKeyManager);

    /* 404 时上游常直接给替代模型（如 "use models/gemini-3.8-flash"）。
     * 只把它做成「一键切换」按钮，绝不自动改设置——改哪个模型必须由你点。 */
    const bindGeminiSuggest = () => {
      const b = $('#gm-use-suggest') || $('#ocr-use-suggest');
      if (!b) return;
      b.addEventListener('click', () => {
        saveSettings({ geminiModel: b.dataset.model });
        MISC_UI.geminiSuggestion = '';
        MISC_UI.geminiMsg = `已保存模型 ${b.dataset.model}，请再点「真实图片测试」确认这个账号能用它看图。`;
        toast('已切换模型：' + b.dataset.model, 'ok');
        renderRoute();
      });
    };
    bindGeminiSuggest();

    $('#gm-models-load')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = '拉取中…';
      const typed = $('#set-gemini-model')?.value.trim();
      if (typed) saveSettings({ geminiModel: typed });
      try {
        const r = await geminiListModels();
        MISC_UI.geminiModels = r.models;
        MISC_UI.geminiMsg = `拉取成功：${r.total} 个可调用生成模型。选中后点「应用所选」，再点「真实图片测试」。`;
        toast('模型列表已拉取', 'ok');
      } catch (err) {
        MISC_UI.geminiModels = null;
        MISC_UI.geminiMsg = '拉取失败：' + err.message;
        toast('拉取失败：' + err.message, 'bad', 5000);
      } finally { btn.disabled = false; btn.textContent = '拉取可用模型'; renderRoute(); }
    });

    $('#gm-model-apply')?.addEventListener('click', () => {
      const v = $('#gm-model-select')?.value;
      if (!v) return;
      saveSettings({ geminiModel: v });
      MISC_UI.geminiMsg = `已保存模型 ${v}。下一步点「真实图片测试」确认可调用。`;
      toast('已应用：' + v, 'ok');
      renderRoute();
    });

    $('#gm-model-test')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = '测试中…';
      const v = $('#gm-model-select')?.value || $('#set-gemini-model')?.value.trim();
      if (v) saveSettings({ geminiModel: v });
      /* 必须先清掉上一条提示，否则 finally 里的 renderRoute 会带着旧文案重渲染，
         把刚插入的「改用 …」按钮冲掉（已实测踩过）。 */
      MISC_UI.geminiMsg = '';
      MISC_UI.geminiSuggestion = '';
      try {
        const r = await OcrProviders.testGemini({ model: v });
        if (r.ok) {
          MISC_UI.geminiMsg = `通过：${r.model} 用真实图片调用成功（${r.elapsedMs} ms，返回「${r.text}」）。`;
          toast('模型可用', 'ok');
        } else {
          MISC_UI.geminiMsg = r.error;
          MISC_UI.geminiSuggestion = r.suggestion || '';
        }
      } catch (err) { MISC_UI.geminiMsg = '测试失败：' + err.message; }
      finally { btn.disabled = false; btn.textContent = '真实图片测试'; renderRoute(); }
    });

    $('#ocr-gemini-test')?.addEventListener('click', async () => {
      const el = $('#ocr-gemini-test-msg'); if (!el) return;
      const model = $('#set-gemini-model')?.value.trim();
      if (model) saveSettings({ geminiModel: model });
      el.innerHTML = '<span class="muted">正在用真实图片测试 Gemini…（最多 25 秒）</span>';
      try {
        const r = await OcrProviders.testGemini({ model });
        if (r.ok) el.innerHTML = `<span style="color:var(--green)">通过：${esc(r.model)} 真实图片调用成功（${r.elapsedMs} ms）；列表 ${r.count} 个模型</span>`;
        else el.innerHTML = `<span style="color:var(--red)">失败：${esc(r.error)}</span>` +
          (r.suggestion ? `　<button class="btn sm" id="ocr-use-suggest" data-model="${esc(r.suggestion)}">改用 ${esc(r.suggestion)} 并保存</button>` : '');
        bindGeminiSuggest();
      } catch (e) { el.innerHTML = `<span style="color:var(--red)">失败：${esc(e.message)}</span>`; }
    });
    const tbShowUsage = () => {
      const g = GeminiUsage.totals();
      const sf = (OcrUsage.get() || {}).siliconflow || { calls: 0, totalTokens: 0 };
      const a = $('#ocr-usage-requests'), b = $('#ocr-usage-tokens'), c = $('#ocr-usage-breakdown');
      const reqs = (+g.requests || 0) + (+sf.calls || 0);
      const toks = (+g.totalTokens || 0) + (+sf.totalTokens || 0);
      if (a) a.textContent = String(reqs);
      if (b) b.textContent = toks.toLocaleString();
      if (c) c.textContent = `Gemini ${g.requests || 0} 次 / ${(g.totalTokens || 0).toLocaleString()} tok；硅基流动 ${sf.calls || 0} 次 / ${(+sf.totalTokens || 0).toLocaleString()} tok`;
    };
    tbShowUsage();
    $('#ocr-estimate')?.addEventListener('click', () => {
      const el = $('#ocr-estimate-msg'); if (!el) return;
      const price = parseFloat($('#ocr-price')?.value || '');
      const pages = parseInt($('#ocr-remaining')?.value || '0', 10);
      const est = GeminiUsage.estimate(pages, Number.isFinite(price) ? price : null);
      const sf = (OcrUsage.get() || {}).siliconflow || { calls: 0, totalTokens: 0 };
      const sfPer = sf.calls ? (+sf.totalTokens || 0) / sf.calls : 0;
      const parts = [];
      if (est) parts.push(`Gemini：观测 ${est.observedRequests} 次 / ${est.observedTokens.toLocaleString()} tokens，平均 ${est.tokensPerRequest.toLocaleString()} tokens/次；剩余 ${pages} 页预计 ${est.projectedTokens.toLocaleString()} tokens${est.projectedCost != null ? `，按所填单价约 ${est.projectedCost} 元` : '（未填单价，不计算金额）'}`);
      if (sfPer > 0) {
        const sfTok = Math.round(sfPer * pages);
        const hasPrice = (+SETTINGS.siliconflowPriceIn || 0) > 0 || (+SETTINGS.siliconflowPriceOut || 0) > 0;
        parts.push(`硅基流动：观测 ${sf.calls} 次 / ${(+sf.totalTokens || 0).toLocaleString()} tokens，平均 ${Math.round(sfPer).toLocaleString()} tokens/次；剩余 ${pages} 页预计 ${sfTok.toLocaleString()} tokens${hasPrice ? '（金额按 OCR 工作台填的输入/输出单价计算）' : '（未填单价，不计算金额）'}`);
      }
      if (!parts.length) { el.innerHTML = '<span class="muted">尚无真实调用数据，无法估算。先完成一次真实识别后再估算。</span>'; return; }
      el.innerHTML = parts.map(esc).join('<br>');
    });
    $('#set-prompt-save')?.addEventListener('click', () => { saveSettings({ handwritingPrompt: $('#set-prompt').value }); toast('提示词已保存', 'ok'); });
    $('#set-prompt-reset')?.addEventListener('click', () => { saveSettings({ handwritingPrompt: DEFAULT_SETTINGS.handwritingPrompt }); $('#set-prompt').value = DEFAULT_SETTINGS.handwritingPrompt; toast('已恢复默认提示词', 'ok'); });
    $$('[data-clear-key]').forEach(b => b.addEventListener('click', () => { KeyStore.clear(b.dataset.clearKey); toast('已清除', 'ok'); renderRoute(); }));

    $('#data-export')?.addEventListener('click', () => exportBackup(false));
    $('#data-export-full')?.addEventListener('click', () => exportBackup(true));
    $('#data-archive')?.addEventListener('click', exportFullArchive);
    $('#data-import')?.addEventListener('click', () => $('#data-file').click());
    $('#data-file')?.addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        await importBackup(data);
      } catch (err) { toast('备份导入失败：' + err.message, 'bad', 5000); }
      e.target.value = '';
    });
    $('#data-csv')?.addEventListener('click', exportWordsCSV);
    $('#data-json')?.addEventListener('click', exportWordsJSON);
    $('#data-default')?.addEventListener('click', restoreDefaultVocabulary);
    $('#data-clear-progress')?.addEventListener('click', clearProgress);
    $('#data-clear-all')?.addEventListener('click', clearAllData);
    updateStorageInfo();
  }
};

function applySidebar() {
  const app = $('#app');
  if (!app) return;
  app.classList.toggle('collapsed', !!SETTINGS.sidebarCollapsed);
}

async function updateStorageInfo() {
  const el = $('#storage-info');
  if (!el) return;
  try {
    let text = `词库 ${STATE.words.length} 条 · 错题 ${STATE.mistakes.length} 条 · 作业 ${STATE.homework.length} 份 · 教材 ${STATE.textbooks.length} 本`;
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      text += ` · 已用约 ${(est.usage / 1048576).toFixed(1)} MB`;
    }
    el.textContent = text;
  } catch (e) { el.textContent = '无法读取存储占用信息'; }
}

function openKeyManager() {
  const host = openModal({
    title: '会话密钥管理',
    body: `<div class="field"><label>Gemini API Key</label><input class="input" type="password" id="km-gemini" placeholder="${KeyStore.get('gemini') ? '已保存，输入新值可覆盖' : '未填写'}" autocomplete="off"></div>
      <div class="field" style="margin-top:12px"><label>OCR.space API Key</label><input class="input" type="password" id="km-space" placeholder="${KeyStore.get('ocrspace') ? '已保存，输入新值可覆盖' : '未填写'}" autocomplete="off"></div>
      <div class="hint" style="margin-top:10px">仅保存在 sessionStorage，关闭标签页即清除；不会写入 LocalStorage 或导出文件。</div>`,
    footer: `<button class="btn danger" id="km-clear">全部清除</button><span class="spacer"></span><button class="btn" data-modal-close>取消</button><button class="btn primary" id="km-save">保存到本次会话</button>`
  });
  $('#km-save', host).addEventListener('click', () => {
    const g = $('#km-gemini', host).value.trim(), s = $('#km-space', host).value.trim();
    if (g) KeyStore.set('gemini', g);
    if (s) KeyStore.set('ocrspace', s);
    toast('已保存到本次会话', 'ok'); closeModal(); renderRoute();
  });
  $('#km-clear', host).addEventListener('click', () => { KeyStore.clear('gemini'); KeyStore.clear('ocrspace'); closeModal(); toast('已清除全部密钥', 'ok'); renderRoute(); });
}

async function buildBackupPayload(includeImages = false) {
  const bookpages = await DB.all('bookpages');
  const bookentries = await DB.all('bookentries');
  const bookimages = includeImages ? await DB.all('bookimages') : null;
  const payload = {
    app: 'English Vocabulary Lab', version: 2, exportedAt: new Date().toISOString(),
    note: includeImages ? '包含教材结构、词条、页面缩略图和整页原图；原始教材 PDF 不包含。' : '包含教材结构、词条、页面缩略图与作业图片；原始教材 PDF 与整页原图不包含。',
    /* 导出前显式剔除任何密钥类字段：即使将来有人把 Key 塞进 SETTINGS 也不会泄露 */
    settings: (() => {
      const s = { ...SETTINGS };
      Object.keys(s).forEach(k => {
        if (/^(apiKey|key|geminiKey|siliconflowKey|ocrspaceKey|authorization)$/i.test(k) || /authorization/i.test(k)) delete s[k];
      });
      return s;
    })(),
    words: STATE.words, phrases: STATE.phrases, groups: STATE.groups,
    mistakes: STATE.mistakes, assignments: STATE.assignments, homework: STATE.homework, sessions: STATE.sessions,
    textbooks: STATE.textbooks, bookpages, bookentries, bookjobs: STATE.bookjobs
  };
  if (bookimages) payload.bookimages = bookimages;
  return payload;
}

async function exportBackup(includeImages = false) {
  if (includeImages && typeof includeImages !== 'boolean') includeImages = false;
  if (includeImages) {
    const ok = await confirmDialog('含教材页面原图的备份可能达到数百 MB，导出与恢复都需要较长时间。原始教材 PDF 仍不包含。继续？', { okText: '导出含原图' });
    if (!ok) return;
  }
  const payload = await buildBackupPayload(includeImages);
  downloadFile(`evlab-backup-${todayKey()}${includeImages ? '-full' : ''}.json`, JSON.stringify(payload), 'application/json');
  toast(includeImages ? '备份已导出：含教材页面原图，原始 PDF 不包含' : '备份已导出：含教材结构、词条与缩略图；原始 PDF 不包含', 'ok', 5000);
}

/* ---------------- 完整教材归档（ZIP，store 模式，无外部依赖） ---------------- */
const ZIP_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

async function zipCrc32(blob) {
  let crc = 0xFFFFFFFF;
  const CHUNK = 2 * 1024 * 1024;
  for (let off = 0; off < blob.size; off += CHUNK) {
    const buf = new Uint8Array(await blob.slice(off, off + CHUNK).arrayBuffer());
    for (let i = 0; i < buf.length; i++) crc = ZIP_CRC_TABLE[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
    if (off + CHUNK < blob.size) await new Promise(r => setTimeout(r, 0));
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

async function buildZip(files) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() >> 1) & 31);
  const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const size = f.blob.size;
    const crc = await zipCrc32(f.blob);
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, size, true); lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true); lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);
    parts.push(lh, f.blob);
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true); cv.setUint32(16, crc, true); cv.setUint32(20, size, true);
    cv.setUint32(24, size, true); cv.setUint16(28, nameBytes.length, true); cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true); cv.setUint16(34, 0, true); cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true); cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    central.push(ch);
    offset += lh.length + size;
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const eocd = new Uint8Array(22);
  const e = new DataView(eocd.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(4, 0, true); e.setUint16(6, 0, true);
  e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, centralSize, true); e.setUint32(16, offset, true); e.setUint16(20, 0, true);
  return new Blob([...parts, ...central, eocd], { type: 'application/zip' });
}

function archiveSafeName(name, used) {
  const base = String(name || 'book.pdf').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120) || 'book.pdf';
  let out = base, i = 2;
  while (used.has(out)) { out = base.replace(/(\.[^.]+)?$/, `-${i}$1`); i++; }
  used.add(out);
  return out;
}

async function exportFullArchive() {
  const allFiles = await DB.all('bookfiles');
  const pdfs = allFiles.filter(f => f && f.blob && f.blob.size);
  const totalBytes = pdfs.reduce((n, f) => n + f.blob.size, 0);
  const books = STATE.textbooks || [];
  const ok = await confirmDialog(
    `完整教材归档会包含 ${pdfs.length} 个原始扫描 PDF（合计约 ${(totalBytes / 1048576).toFixed(1)} MB）、教材目录与 Lesson、页面识别结果、人工校对结果、原书顺序、学习进度、错题与作业关联。导出需要一些时间。轻量 JSON 备份不含原始 PDF。继续？`,
    { okText: '导出完整归档' }
  );
  if (!ok) return;
  toast('正在生成完整教材归档，请保持页面打开…', 'info', 4000);
  const payload = await buildBackupPayload(false);
  const used = new Set();
  const pdfEntries = pdfs.map(f => {
    const name = archiveSafeName(f.name, used);
    return { file: f, name, path: `original/${name}` };
  });
  const manifest = {
    app: 'English Vocabulary Lab', archiveVersion: 1, exportedAt: new Date().toISOString(),
    note: '原始扫描 PDF 仅存放在 original/ 下；backup.json 不包含原始 PDF。整页渲染图可由原始 PDF 重新生成，未重复打包。',
    counts: { textbooks: books.length, originalPdfs: pdfs.length, entries: (await DB.all('bookentries')).length, pages: (await DB.all('bookpages')).length },
    textbooks: books.map(b => ({
      id: b.id, title: b.title, publisher: b.publisher || '', edition: b.edition || '', isbn: b.isbn || '',
      pageCount: b.pageCount || 0, lessonStatus: b.lessonStatus || 'unassigned',
      parts: (b.toc || []).filter(t => t.type === 'part').length,
      lessons: (b.toc || []).filter(t => t.type === 'lesson').length,
      files: (b.files || []).map(f => ({ name: f.name, size: f.size }))
    })),
    originalPdfs: pdfEntries.map(x => ({ bookId: x.file.bookId, name: x.file.name, size: x.file.blob.size, path: x.path }))
  };
  const readme = [
    'English Vocabulary Lab · 完整教材归档',
    '',
    '目录说明：',
    '  original/      原始扫描 PDF。这是本归档中唯一保存原始教材文件的位置。',
    '  backup.json    轻量备份：教材目录与 Lesson、页面文字/识别结果、词条与人工校对、',
    '                 原书顺序、学习进度、错题与作业关联。不含原始 PDF。',
    '  manifest.json  归档清单：教材、Lesson 数量、原始 PDF 文件名与大小。',
    '',
    '恢复方法：',
    '  1. 在应用「设置 → 数据管理」中导入 backup.json，恢复目录、词条与学习记录。',
    '  2. 原始 PDF 需要从 original/ 重新导入对应教材，才能继续整页 OCR 或重新渲染。',
    '',
    '注意：本归档为 ZIP（不压缩存储），可用系统解压工具打开。'
  ].join('\r\n');
  const zipFiles = [
    { name: 'manifest.json', blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }) },
    { name: 'backup.json', blob: new Blob([JSON.stringify(payload)], { type: 'application/json' }) },
    { name: 'README.txt', blob: new Blob([readme], { type: 'text/plain;charset=utf-8' }) },
    ...pdfEntries.map(x => ({ name: x.path, blob: x.file.blob }))
  ];
  const zip = await buildZip(zipFiles);
  downloadFile(`evlab-full-archive-${todayKey()}.zip`, zip, 'application/zip');
  toast(`完整教材归档已导出：${(zip.size / 1048576).toFixed(1)} MB，含 ${pdfs.length} 个原始 PDF`, 'ok', 7000);
}

async function importBackup(data) {
  const SAFE_ID = /^[A-Za-z0-9_:.~-]{1,140}$/;
  const safeRec = (x) => {
    if (!SAFE_ID.test(String(x.id || ''))) x.id = uid('imp');
    ['refId', 'masterWordId', 'bookId', 'lessonId', 'entryId', 'assignmentId', 'homeworkId'].forEach(k => {
      if (k in x && x[k] && !SAFE_ID.test(String(x[k]))) x[k] = '';
    });
    return x;
  };
  const arr = (v) => Array.isArray(v)
    ? v.filter(x => x && typeof x === 'object' && x.id).map(safeRec)
    : [];
  if (!data || !Array.isArray(data.words)) throw new Error('不是有效的备份文件（缺少 words 数组）');
  const words = arr(data.words);
  if (!words.length) throw new Error('备份中的 words 为空或缺少 id，未执行导入');
  const payload = {
    words,
    phrases: arr(data.phrases), groups: arr(data.groups), mistakes: arr(data.mistakes),
    assignments: arr(data.assignments), homework: arr(data.homework), sessions: arr(data.sessions),
    textbooks: arr(data.textbooks), bookpages: arr(data.bookpages), bookentries: arr(data.bookentries), bookjobs: arr(data.bookjobs),
    bookimages: arr(data.bookimages)
  };
  // 目录项 id 也可能来自备份，统一校验，避免注入到未转义的属性中
  payload.textbooks.forEach(b => (b.toc || []).forEach(t => {
    if (!SAFE_ID.test(String(t.id || ''))) t.id = uid('toc');
    if (t.partId && !SAFE_ID.test(String(t.partId))) t.partId = '';
  }));
  let bytes = 0;
  try { bytes = new Blob([JSON.stringify(payload)]).size; } catch (e) { bytes = 0; }
  if (bytes && navigator.storage?.estimate) {
    const est = await navigator.storage.estimate().catch(() => null);
    if (est && est.quota && bytes > Math.max(0, est.quota - (est.usage || 0))) {
      throw new Error(`备份约 ${(bytes / 1048576).toFixed(1)} MB，超过当前可用存储空间。请先清理空间或改用不含教材原图的备份。`);
    }
  }
  const ok = await confirmDialog(`导入备份将覆盖当前全部词库、错题、作业、教材结构与统计（${words.length} 个词条）。建议先导出当前备份。JSON 备份不含原始扫描 PDF：恢复后如需继续整页 OCR，要重新导入原 PDF。继续？`, { danger: true, okText: '覆盖导入' });
  if (!ok) return;
  for (const store of ['words', 'phrases', 'groups', 'mistakes', 'assignments', 'homework', 'sessions', 'textbooks', 'bookpages', 'bookimages', 'bookentries', 'bookjobs', 'bookfiles']) {
    await DB.clear(store);
  }
  await DB.bulk('words', payload.words);
  await DB.bulk('phrases', payload.phrases);
  await DB.bulk('groups', payload.groups);
  await DB.bulk('mistakes', payload.mistakes);
  await DB.bulk('assignments', payload.assignments);
  await DB.bulk('homework', payload.homework);
  await DB.bulk('sessions', payload.sessions);
  await DB.bulk('textbooks', payload.textbooks);
  await DB.bulk('bookpages', payload.bookpages);
  await DB.bulk('bookentries', payload.bookentries);
  await DB.bulk('bookjobs', payload.bookjobs);
  if (payload.bookimages.length) await DB.bulk('bookimages', payload.bookimages);
  if (data.settings) saveSettings(data.settings);
  Object.keys(TB_CACHE).forEach(k => delete TB_CACHE[k]);
  await loadAll();
  toast('备份已恢复；原始教材 PDF 需重新导入才能继续整页 OCR', 'ok', 5000);
  renderRoute();
}

async function restoreDefaultVocabulary() {
  const ok = await confirmDialog('恢复默认词库会删除你添加或修改的全局词条与错题，但保留教材中心的结构和已确认词条；教材词条会重新合并到新主档。是否继续？', { danger: true, okText: '恢复默认' });
  if (!ok) return;
  const bookEntries = await DB.all('bookentries');
  await DB.clear('words'); await DB.clear('phrases'); await DB.clear('groups'); await DB.clear('mistakes');
  await DB.bulk('words', SEED_WORDS.map(w => ({ ...w, origin: 'seed', stats: { seen: 0, correct: 0, wrong: 0, streak: 0 } })));
  await DB.bulk('phrases', SEED_PHRASES.map(p => ({ ...p, stats: { seen: 0, correct: 0, wrong: 0, streak: 0 } })));
  await DB.bulk('groups', SEED_GROUPS.map(g => ({ ...g })));
  localStorage.removeItem('evlab.demo.v1');
  await loadAll();
  for (const e of bookEntries.filter(x => x.confirmed)) {
    const b = TB.getBook(e.bookId); if (!b) continue;
    e.masterWordId = ''; e.confirmed = false;
    await TB.mergeEntryToMaster(e, b);
  }
  toast('已恢复默认词库；教材结构与来源已保留', 'ok', 4000); renderRoute();
}

async function clearProgress() {
  const ok = await confirmDialog('清除全部学习记录（错题、复习间隔、答题统计、历史作业），词库与设置保留？', { danger: true, okText: '清除记录' });
  if (!ok) return;
  for (const store of ['mistakes', 'sessions', 'homework', 'assignments']) await DB.clear(store);
  STATE.mistakes = []; STATE.sessions = []; STATE.homework = []; STATE.assignments = [];
  for (const w of STATE.words) {
    w.status = 'new'; w.stats = { seen: 0, correct: 0, wrong: 0, streak: 0, lastAt: 0 };
    await DB.put('words', w);
  }
  toast('学习记录已清除', 'ok'); renderRoute();
}

async function clearAllData() {
  const ok = await confirmDialog('这会删除词库、错题、作业图片、统计与设置，且不可恢复。建议先导出备份。确定清除全部数据？', { danger: true, okText: '我已备份，清除全部' });
  if (!ok) return;
  const ok2 = await confirmDialog('最后确认：清除后需要重新载入页面才能恢复预置词库。继续？', { danger: true, okText: '确认清除' });
  if (!ok2) return;
  for (const store of ['words', 'phrases', 'groups', 'mistakes', 'assignments', 'homework', 'sessions', 'textbooks', 'bookpages', 'bookimages', 'bookentries', 'bookjobs', 'bookfiles']) await DB.clear(store);
  Object.keys(TB_CACHE).forEach(k => delete TB_CACHE[k]);
  localStorage.removeItem(SETTINGS_KEY);
  localStorage.removeItem('evlab.fallback.v1');
  localStorage.removeItem('evlab.demo.v1');
  KeyStore.clear('gemini'); KeyStore.clear('ocrspace');
  SETTINGS = { ...DEFAULT_SETTINGS };
  saveSettings({});
  await loadAll();
  toast('已清除全部数据并恢复预置词库', 'ok');
  location.hash = '#/dashboard';
  renderRoute();
}
