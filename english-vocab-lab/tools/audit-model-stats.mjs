import fs from 'fs';

const data = JSON.parse(fs.readFileSync('E:/Git/english-vocab-lab/audit/audit-raw.json', 'utf8'));
const anomalies = fs.readFileSync('E:/Git/english-vocab-lab/audit/entry-anomalies.csv', 'utf8')
  .replace(/^\uFEFF/, '').split(/\r?\n/).slice(1).filter(Boolean).map(line => {
    const cells = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { cells.push(cur); cur = ''; } else cur += c;
    }
    cells.push(cur);
    return { page: +cells[0], word: cells[1], field: cells[3], severity: cells[4], issue: cells[5] };
  });

const modelOf = p => p.sf ? p.sf.model : (p.gm ? p.gm.model : (p.method === 'text' ? 'text-layer' : '未知'));
const pages = data.pages;
const entries = data.entries;
const pageModel = new Map(pages.map(p => [p.n, modelOf(p)]));

const modelStats = {};
pages.forEach(p => {
  const m = modelOf(p);
  modelStats[m] = modelStats[m] || { pages: 0, entries: 0, missingMeaning: 0, missingIpa: 0, missingPos: 0, anomalies: 0, lowPages: 0, highPages: 0, ms: 0, tokens: 0, calls: 0 };
  const s = modelStats[m];
  s.pages++;
  s.ms += (p.sf && p.sf.ms) || (p.gm && p.gm.ms) || 0;
  s.tokens += (p.sf && p.sf.tok) || (p.gm && p.gm.tok) || 0;
  s.calls += (p.sf && p.sf.attempts) || (p.gm && p.gm.attempts) || 1;
  const list = entries.filter(e => e.page === p.n);
  s.entries += list.length;
  s.missingMeaning += list.filter(e => !e.meaning.trim()).length;
  s.missingIpa += list.filter(e => !e.phonetic.trim()).length;
  s.missingPos += list.filter(e => !e.pos.trim()).length;
  if (p.type === 'vocabulary_lesson' && list.length > 0 && list.length < 3) s.lowPages++;
  if (list.length > 40) s.highPages++;
});
anomalies.forEach(a => {
  const m = pageModel.get(a.page);
  if (m && modelStats[m]) modelStats[m].anomalies++;
});

Object.values(modelStats).forEach(s => {
  s.entriesPerPage = +(s.entries / s.pages).toFixed(1);
  s.anomaliesPer100 = s.entries ? +(s.anomalies / s.entries * 100).toFixed(1) : 0;
  s.missingMeaningRate = s.entries ? +(s.missingMeaning / s.entries * 100).toFixed(2) : 0;
  s.missingIpaRate = s.entries ? +(s.missingIpa / s.entries * 100).toFixed(2) : 0;
});

/* 页面级特征 */
const zeroByType = {};
pages.forEach(p => {
  const c = entries.filter(e => e.page === p.n).length;
  if (!c) zeroByType[p.type || '(空)'] = (zeroByType[p.type || '(空)'] || 0) + 1;
});
const contPages = pages.filter(p => p.cont > 0).map(p => p.n);
const splitPages = pages.filter(p => p.sf && p.sf.split).map(p => p.n);

const out = {
  at: new Date().toISOString(),
  models: modelStats,
  zeroEntryPagesByType: zeroByType,
  zeroEntryPagesTotal: pages.filter(p => !entries.some(e => e.page === p.n)).length,
  continuationPages: contPages,
  splitModePages: splitPages,
  entryTotal: entries.length,
  pageTotal: pages.length
};
fs.writeFileSync('E:/Git/english-vocab-lab/audit/model-stats.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
