import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/* 恢复验证：只读解包目录，校验计数、页码、原始 OCR、修复痕迹、确认状态、关系与校验和。 */

const DIR = 'E:/Git/english-vocab-lab/backup/restore-test-2026-11-26/2026-11-26';
const EXP = { pages: 430, entries: 4156, repairs: 64, confirmed: 0, images: 430 };
const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail)); };

const data = JSON.parse(fs.readFileSync(`${DIR}/data.json`, 'utf8'));
const manifest = JSON.parse(fs.readFileSync(`${DIR}/manifest.json`, 'utf8'));

ck('JSON 可完整解析', true, { bytes: fs.statSync(`${DIR}/data.json`).size });
ck('词条数 = 4,156', data.entries.length === EXP.entries, { got: data.entries.length });
ck('页面数 = 430', data.pages.length === EXP.pages, { got: data.pages.length });

const nos = data.pages.map(p => p.pageNo).sort((a, b) => a - b);
const missing = Array.from({ length: 430 }, (_, i) => i + 1).filter(n => !nos.includes(n));
ck('pageNo 1–430 完整且无重号', missing.length === 0 && new Set(nos).size === 430, { missing, unique: new Set(nos).size });

const emptyRaw = data.pages.filter(p => !String(p.ocrRaw || '').trim()).map(p => p.pageNo);
ck('430 页原始 OCR 均非空', emptyRaw.length === 0, { empty: emptyRaw });

const repairs = data.entries.filter(e => e.originalFields && e.originalFields.definition);
ck('64 条 originalFields 存在', repairs.length === EXP.repairs, { got: repairs.length });
const repairsBad = repairs.filter(e => !e.originalFields || !('meaning' in e.originalFields) || !('definition' in e.originalFields));
ck('修复记录字段结构完整', repairsBad.length === 0, { bad: repairsBad.length });

const confirmed = data.entries.filter(e => e.confirmed).length;
ck('confirmed 状态未被改变（0）', confirmed === EXP.confirmed, { got: confirmed });

const pageSet = new Set(data.pages.map(p => p.pageNo));
const orphans = data.entries.filter(e => !pageSet.has(e.pageNo));
ck('词条与页面关系正常（无孤儿）', orphans.length === 0, { orphans: orphans.length });

const dupPages = data.pages.length - new Set(nos).size;
ck('无重复页面记录', dupPages === 0, { dup: dupPages });

const imgFiles = fs.readdirSync(`${DIR}/pages`).filter(f => f.endsWith('.jpg'));
const small = imgFiles.filter(f => fs.statSync(path.join(DIR, 'pages', f)).size < 1024);
ck('430 张页面图存在且非空', imgFiles.length === EXP.images && small.length === 0, { images: imgFiles.length, small: small.length });

const csvLines = fs.readFileSync(`${DIR}/entries.csv`, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
ck('CSV 行数 = 4,156 + 表头', csvLines.length === EXP.entries + 1, { rows: csvLines.length - 1 });

const pdf = fs.statSync(`${DIR}/HY新版专四词汇8000.pdf`);
ck('原始 PDF 完整（字节数一致）', pdf.size === 216240039, { bytes: pdf.size });

/* 校验和：逐文件比对 manifest */
const sha256 = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
let hashOk = 0, hashBad = [];
for (const f of manifest.files) {
  const p = path.join(DIR, f.path);
  if (!fs.existsSync(p)) { hashBad.push({ path: f.path, reason: 'missing' }); continue; }
  const h = sha256(p);
  if (h === f.sha256) hashOk++; else hashBad.push({ path: f.path, reason: 'hash' });
}
ck('manifest 全部文件校验和一致', hashBad.length === 0, { ok: hashOk, total: manifest.files.length, bad: hashBad.slice(0, 5) });

const pass = checks.filter(c => c.ok).length;
const out = {
  at: new Date().toISOString(),
  recoveryDir: DIR,
  summary: { total: checks.length, passed: pass, failed: checks.length - pass },
  expected: EXP, checks,
  backup: { zip: 'HY-Vocab-Backup-2026-11-26.zip', zipBytes: 380958720, zipSha256: 'bac68094afcdc8c724aa39fafbe54a3b2eb6db3eb570a665f76d52e88b9d55e5', manifestFiles: manifest.files.length }
};
fs.writeFileSync('E:/Git/english-vocab-lab/backup/recovery-test-2026-11-26.json', JSON.stringify(out, null, 1));
console.log(`\nRECOVERY SUMMARY passed ${pass} / ${checks.length}`);
process.exit(pass === checks.length ? 0 : 1);
