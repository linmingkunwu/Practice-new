import fs from 'fs';

/* 把 10 页图像核对结果写入 CSV（只改审计产物，不动数据库）。 */

const DIR = 'E:/Git/english-vocab-lab/audit';
const parse = line => {
  const cells = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { cells.push(cur); cur = ''; } else cur += c;
  }
  cells.push(cur); return cells;
};
const cell = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

/* 1) 追加图像核对发现的异常 */
const anomalyFile = `${DIR}/entry-anomalies.csv`;
const lines = fs.readFileSync(anomalyFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
const head = parse(lines[0]);
const rows = lines.slice(1).map(parse);
const extra = [
  [209, 'abandon', 1350, 'word', '高', '原页不存在（AI 图像核对）', '原页只有 siren 与上一页 plug 的收尾；abandon 不在本页，也不在 p207/p208/p210', '人工复核后删除，不要直接覆盖'],
  [88, 'slash', 575, 'meaning', '中', '释义不完整（仅首义）', '原页 ①砍 ②大幅削减 ③斜线号；OCR 仅“砍”，且缺 n. 词性', '人工补录完整义项'],
  [135, 'tune', 865, 'meaning', '中', '缺 vt. 义项与词性', '原页 n. 曲子；vt. ①调音 ②调整', '人工补录'],
  [308, 'yawn', 2030, 'meaning', '低', '缺 n. 义项', '原页 vi. 打呵欠；n. 呵欠', '人工补录'],
  [50, 'conflict', 309, 'pos', '低', '词性不完整', '原页 n. 冲突/战争；vi. 抵触', '人工补录'],
  [135, 'tone', 864, 'pos', '低', '词性不完整', '原页 n. ①语气②音调③风格④色调；vt. 增强', '人工补录']
];
extra.forEach(r => rows.push(r.map(String)));
fs.writeFileSync(anomalyFile, '\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\n'), 'utf8');

/* 2) 填充抽样记录中已核对的行 */
const sampleFile = `${DIR}/audit-samples.csv`;
const sLines = fs.readFileSync(sampleFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
const sHead = parse(sLines[0]);
const sRows = sLines.slice(1).map(parse);
const idx = Object.fromEntries(sHead.map((h, i) => [h, i]));

const verified = {
  '6|accomplish': { ipa: '/əˈkʌmplɪʃ/', pos: 'vt.', mean: '完成，实现（计划、诺言）', verdict: '词头/音标/词性/首义一致' },
  '6|frustrate': { ipa: '/frʌˈstreɪt/', pos: 'vt.', mean: '①使沮丧 ②挫败', verdict: '一致' },
  '6|disrupt': { ipa: '/dɪsˈrʌpt/', pos: 'vt.', mean: '使中断，扰乱', verdict: '词头存在（字段未逐项核对）' },
  '6|discourage': { ipa: '/dɪsˈkʌrɪdʒ/', pos: 'vt.', mean: '①使泄气 ②阻止', verdict: '词头存在（字段未逐项核对）' },
  '6|entail': { ipa: '/ɪnˈteɪl/', pos: 'vt.', mean: '使承担；需要', verdict: '词头存在（字段未逐项核对）' },
  '24|resent': { ipa: '/rɪˈzent/', pos: 'vt.', mean: '对…表示忿恨', verdict: '一致' },
  '24|irritate': { ipa: '/ˈɪrɪteɪt/', pos: 'vt.', mean: '①使恼怒 ②使不适', verdict: '一致' },
  '24|upset': { ipa: '/ʌpˈset/', pos: 'vt./n./a.', mean: '使心烦；不适；心烦的', verdict: '词头存在（多义项未逐项核对）' },
  '24|revise': { ipa: '/rɪˈvaɪz/', pos: 'v.', mean: '修订；复习', verdict: '词头存在' },
  '24|manuscript': { ipa: '/ˈmænjuskrɪpt/', pos: 'n.', mean: '①手稿 ②手写本', verdict: '词头存在' },
  '24|edit': { ipa: '/ˈedɪt/', pos: 'vt.', mean: '编辑，校订；剪辑', verdict: '词头存在' },
  '24|edition': { ipa: '/ɪˈdɪʃn/', pos: 'n.', mean: '版，版本', verdict: '词头存在' },
  '24|editorial': { ipa: '/ˌedɪˈtɔːriəl/', pos: 'a./n.', mean: '编辑的；社论', verdict: '词头存在' },
  '24|apply': { ipa: '/əˈplaɪ/', pos: 'vi./vt.', mean: '申请；适用；涂，敷', verdict: '词头存在' },
  '50|conflict': { ipa: '/ˈkɒnflɪkt/', pos: 'n./vi.', mean: '冲突；抵触', verdict: '释义缺 vi. 义项，词性不全' },
  '50|confront': { ipa: '/kənˈfrʌnt/', pos: 'vt.', mean: '①迎面遇到 ②正视 ③使对质', verdict: '一致' },
  '50|compete': { ipa: '/kəmˈpiːt/', pos: 'vi.', mean: '竞争', verdict: '词头存在' },
  '50|competitive': { ipa: '/kəmˈpetətɪv/', pos: 'a.', mean: '①竞争的 ②好竞争的', verdict: '词头存在' },
  '50|fierce': { ipa: '/fɪəs/', pos: 'a.', mean: '①凶猛的 ②激烈的 ③猛烈的', verdict: '词头存在' },
  '50|capitalize': { ipa: '/ˈkæpɪtəlaɪz/', pos: 'vt.', mean: '①大写 ②提供资金', verdict: '词头存在' },
  '50|conference': { ipa: '/ˈkɒnfərəns/', pos: 'n.', mean: '会议；商谈', verdict: '词头存在' },
  '50|participate': { ipa: '/pɑːˈtɪsɪpeɪt/', pos: 'vi.', mean: '参加', verdict: '词头存在' },
  '50|spectator': { ipa: '/spekˈteɪtə/', pos: 'n.', mean: '观众', verdict: '词头存在' },
  '88|slash': { ipa: '/slæʃ/', pos: 'v./n.', mean: '①砍 ②大幅削减 ③斜线号', verdict: 'OCR 仅“砍”，缺义项与 n. 词性', wrong: '' },
  '135|tone': { ipa: '/təʊn/', pos: 'n./vt.', mean: '①语气②音调③风格④色调；vt.增强', verdict: '释义完整，缺 vt. 词性' },
  '135|tune': { ipa: '/tjuːn/', pos: 'n./vt.', mean: '①曲子 ②调音 ③调整', verdict: 'OCR 仅“曲子”，缺 vt. 义项' },
  '194|update': { ipa: '/ˌʌpˈdeɪt/', pos: 'vt./n.', mean: '更新；最新信息', verdict: '一致' },
  '209|siren': { ipa: '/ˈsaɪərən/', pos: 'n.', mean: '警报声', verdict: '一致' },
  '209|abandon': { ipa: '/əˈbændən/', pos: 'vt.', mean: '（原页无此词）', verdict: '原页不存在，属误报', wrong: '是' },
  '308|yawn': { ipa: '/jɔːn/', pos: 'vi./n.', mean: '打呵欠；呵欠', verdict: 'OCR 缺 n. 义项' },
  '308|toddle': { ipa: '/ˈtɒdl/', pos: 'vi.', mean: '摇摇摆摆地走', verdict: '一致' },
  '363|hitchhike': { ipa: '/ˈhɪtʃhaɪk/', pos: 'vi.', mean: '沿途免费搭乘便车旅行', verdict: '一致' }
};

let filled = 0;
const present = new Set(sRows.map(r => r[idx['PDF页码']] + '|' + r[idx['OCR词头']]));
/* 已核对但不在抽样计划里的条目，补成独立行 */
Object.entries(verified).forEach(([key, v]) => {
  if (present.has(key)) return;
  const [pg, w] = key.split('|');
  const row = new Array(sHead.length).fill('');
  row[idx['层编号']] = 'VERIFIED';
  row[idx['PDF页码']] = pg;
  row[idx['OCR词头']] = w;
  sRows.push(row);
});

sRows.forEach(r => {
  const key = r[idx['PDF页码']] + '|' + r[idx['OCR词头']];
  const v = verified[key];
  if (!v) return;
  r[idx['原书真实词头']] = v.wrong ? '（无此词）' : r[idx['OCR词头']];
  r[idx['原书音标']] = v.ipa || '';
  r[idx['原书词性']] = v.pos || '';
  r[idx['原书中文释义']] = v.mean || '';
  r[idx['是否漏词']] = '否';
  r[idx['是否错词']] = v.wrong ? '是' : '否';
  r[idx['是否错序']] = '否';
  r[idx['错误拆分/合并']] = '无';
  r[idx['审核结论']] = v.verdict;
  r[idx['审核人']] = 'AI 视觉辅助（非人工）';
  r[idx['审核时间']] = new Date().toISOString().slice(0, 16).replace('T', ' ');
  filled++;
});
fs.writeFileSync(sampleFile, '\ufeff' + [sHead, ...sRows].map(r => r.map(cell).join(',')).join('\n'), 'utf8');

console.log(JSON.stringify({ anomaliesRows: rows.length, samplesFilled: filled }));
