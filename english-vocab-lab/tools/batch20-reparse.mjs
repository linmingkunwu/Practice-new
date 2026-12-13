import fs from 'fs';
import path from 'path';

/* 用修复后的解析器重新解析已落盘的原始模型返回。
 * 不发起任何 API 请求：原始响应在 .model-text.txt 中，重解析只消耗本地 CPU，
 * 因此不违反「不重复提交已经成功处理的页面」。
 * 只更新派生字段（词条数/续接片段/去重计数），真实调用指标（usage/attempts/耗时）原样保留。
 */

const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = 'E:/Git/english-vocab-lab/test-shots/batch20';
const OUT = path.join(ROOT, 'raw');
const MANIFEST = path.join(ROOT, 'manifest.json');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const PAD = (n) => String(n).padStart(3, '0');

const list = await (await fetch(BASE + '/json/list')).json();
const target = list.find(t => t.type === 'page');
if (!target) { console.error('no page target'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const p = pend.get(m.id); pend.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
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
await sleep(4000);

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const changes = [];

for (const key of Object.keys(manifest.pages).map(Number).sort((a, b) => a - b)) {
  const rec = manifest.pages[String(key)];
  if (rec.status !== 'PASS') continue;
  const txtPath = path.join(OUT, `p${PAD(key)}.model-text.txt`);
  if (!fs.existsSync(txtPath)) { console.log('missing', txtPath); continue; }
  const text = fs.readFileSync(txtPath, 'utf8');
  let parsed;
  try {
    parsed = await ev(`tbParseOcrJson(${JSON.stringify(text)}, ${key}, {})`);
  } catch (e) {
    console.log('reparse FAIL p' + key, e.message.slice(0, 200)); continue;
  }
  const oldPath = path.join(OUT, `p${PAD(key)}.app-parsed.json`);
  let old = null;
  try { old = JSON.parse(fs.readFileSync(oldPath, 'utf8')); } catch (e) { }
  fs.writeFileSync(oldPath, JSON.stringify(parsed, null, 1));
  const prev = old ? (old.entries || []).length : null;
  rec.entryCount = (parsed.entries || []).length;
  rec.pageType = parsed.pageType;
  rec.duplicatesMerged = parsed.duplicatesMerged ?? null;
  rec.contextKept = parsed.contextKept ?? null;
  rec.rawEntryCount = parsed.rawEntryCount ?? null;
  rec.rejected = (parsed.rejected || []).length;
  rec.continuationFragments = (parsed.continuationFragments || []).length;
  rec.unassignedFragmentCount = parsed.unassignedFragmentCount ?? 0;
  rec.noWordSkipped = parsed.noWordSkipped ?? 0;
  rec.tocCount = (parsed.toc || []).length;
  rec.continuation = parsed.continuation || null;
  if (prev !== rec.entryCount || rec.continuationFragments || rec.unassignedFragmentCount) {
    changes.push({ page: key, entriesBefore: prev, entriesAfter: rec.entryCount,
      fragments: rec.continuationFragments, unassigned: rec.unassignedFragmentCount,
      noWordSkipped: rec.noWordSkipped, rejected: rec.rejected });
  }
  console.log(`p${key} 重解析：词条 ${prev} -> ${rec.entryCount}，续接片段 ${rec.continuationFragments}（unassigned ${rec.unassignedFragmentCount}），静默跳过 ${rec.noWordSkipped}`);
}
manifest.reparsedAt = new Date().toISOString();
manifest.reparseNote = '使用修复后的解析器重解析已落盘原始返回；未发起任何 API 请求，usage/attempts 保持真实调用记录。';
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
const unassignedByPage = Object.keys(manifest.pages).map(Number).sort((a, b) => a - b)
  .map(p => ({ page: p, unassigned: manifest.pages[String(p)].unassignedFragmentCount || 0,
    noWordSkipped: manifest.pages[String(p)].noWordSkipped || 0 }))
  .filter(x => x.unassigned > 0 || x.noWordSkipped > 0);
fs.writeFileSync(path.join(ROOT, 'reparse-report.json'), JSON.stringify({
  changes, unassignedByPage,
  unassignedTotal: unassignedByPage.reduce((a, x) => a + x.unassigned, 0),
  silentSkipTotal: unassignedByPage.reduce((a, x) => a + x.noWordSkipped, 0),
  note: 'unassigned 片段为模型输出的无词头释义分段，原样保留待人工归属，不计入词条、不发起 API 请求；silentSkip 为完全无文本、确实可丢弃的条目。'
}, null, 1));
console.log('\nCHANGES', JSON.stringify(changes, null, 1));
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
