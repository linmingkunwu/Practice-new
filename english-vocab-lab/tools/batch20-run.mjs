import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/* 连续 20 页真实 Gemini 批量识别（PDF p6–p25）
 *
 * 设计要求（对应本轮验收项）：
 *  - 真实调用应用自身的 tbGeminiPage()，走浏览器网络栈；无 Mock/Stub/固定文本
 *  - 逐页落盘：原始模型返回、解析后结构化数据、token 用量、耗时、重试次数
 *  - manifest.json 记录每页状态；已 PASS 的页默认跳过（断点续传、不重复提交）
 *  - 串行执行（并发=1），页间留间隔，避免高并发触发限流
 *  - PAUSE_AFTER=n 可在本进程跑完 n 页后主动停下，模拟中断；下次运行自动续传
 *  - 浏览器每次由 run-suite 新启，等价于「刷新后继续」
 *  - API Key 只经 x-goog-api-key 请求头（由 tbGeminiPage 负责），本脚本不拼 URL key
 */

const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = 'E:/Git/english-vocab-lab/test-shots/batch20';
const OUT = path.join(ROOT, 'raw');
const IMG_DIR = path.join(ROOT, 'pages');
const MANIFEST = path.join(ROOT, 'manifest.json');
const MODEL = (process.env.MODEL || '').trim();
const FORCE = process.env.FORCE === '1';
const PAUSE_AFTER = +(process.env.PAUSE_AFTER || 0);
const TIMEOUT = +(process.env.TIMEOUT || 150000);
const GAP_MS = +(process.env.GAP_MS || 1200);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const PAD = (n) => String(n).padStart(3, '0');

const pages = (process.env.PAGES || '6-25')
  .split(',').flatMap(seg => {
    const m = seg.match(/^(\d+)-(\d+)$/);
    if (m) { const a = +m[1], b = +m[2], out = []; for (let i = a; i <= b; i++) out.push(i); return out; }
    return [+seg];
  }).filter(n => Number.isFinite(n) && n > 0);

fs.mkdirSync(OUT, { recursive: true });

const list = await (await fetch(BASE + '/json/list')).json();
const target = list.find(t => t.type === 'page');
if (!target) { console.error('no page target'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errs = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const p = pend.get(m.id); pend.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') {
    errs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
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
await send('Page.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(4500);

const key = fs.readFileSync('C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt', 'utf8').trim();
await ev(`sessionStorage.setItem('evlab.key.gemini', ${JSON.stringify(key)}); if (${JSON.stringify(MODEL)}) SETTINGS.geminiModel = ${JSON.stringify(MODEL)}; 1`);
const env = await ev(`({ model: SETTINGS.geminiModel, endpoint: SETTINGS.geminiEndpoint, allow: SETTINGS.allowCloudUpload, promptLen: tbOcrPrompt().length, keyInSession: !!sessionStorage.getItem('evlab.key.gemini') })`);
console.log('ENV', JSON.stringify(env));
if (!env.allow) { console.error('allowCloudUpload=false，无法真实上传'); process.exit(1); }

// manifest：读旧状态，保留历史
let manifest = { runAt: null, model: env.model, endpoint: env.endpoint, pages: {} };
if (fs.existsSync(MANIFEST)) {
  try {
    const old = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
    manifest = { ...old, pages: old.pages || {} };
    manifest.model = env.model; manifest.endpoint = env.endpoint;
  } catch (e) { console.log('manifest 读取失败，重建', e.message); }
}
const saveManifest = () => {
  manifest.updatedAt = new Date().toISOString();
  manifest.model = env.model;
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
};

async function injectImage(fp) {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'extract-meta.json'), 'utf8'));
  const rec = cfg.pages.find(p => p.file === path.basename(fp));
  const b64 = fs.readFileSync(fp).toString('base64');
  // 校验：脚本内图像哈希必须与抽取记录一致，防止拿错页
  const sha = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
  if (rec && rec.sha256 !== sha) throw new Error(`图像哈希不符：${path.basename(fp)}`);
  await ev(`window.__IMG=''`);
  for (let i = 0; i < b64.length; i += 300000) {
    await ev(`window.__IMG += ${JSON.stringify(b64.slice(i, i + 300000))}`);
  }
  return { chars: b64.length, sha };
}

function sumUsage(u) {
  if (!u) return null;
  return {
    promptTokenCount: +(u.promptTokenCount || 0),
    candidatesTokenCount: +(u.candidatesTokenCount || 0),
    thoughtsTokenCount: +(u.thoughtsTokenCount || 0),
    totalTokenCount: +(u.totalTokenCount || 0),
  };
}

let ranThisProcess = 0;
for (const pno of pages) {
  const rec = manifest.pages[String(pno)];
  if (!FORCE && rec && rec.status === 'PASS') {
    console.log(`  SKIP p${pno}（manifest 已有 PASS，不重复提交）`);
    continue;
  }
  if (PAUSE_AFTER && ranThisProcess >= PAUSE_AFTER) {
    console.log(`  已按 PAUSE_AFTER=${PAUSE_AFTER} 主动暂停，剩余页面留待续传`);
    break;
  }
  const imgPath = path.join(IMG_DIR, `p${PAD(pno)}.jpg`);
  if (!fs.existsSync(imgPath)) {
    manifest.pages[String(pno)] = { page: pno, status: 'MISSING_IMAGE', error: 'image not found', at: new Date().toISOString() };
    saveManifest(); continue;
  }
  const t0 = Date.now();
  let injected;
  try {
    injected = await injectImage(imgPath);
  } catch (e) {
    manifest.pages[String(pno)] = { page: pno, status: 'FAIL', error: 'inject: ' + e.message, elapsedMs: Date.now() - t0, at: new Date().toISOString() };
    saveManifest(); continue;
  }
  console.log(`  p${pno} 注入 ${injected.chars} chars，开始真实调用…`);
  let r;
  try {
    r = await ev(`(async () => {
      const dataUrl = 'data:image/jpeg;base64,' + window.__IMG;
      window.__ST = [];
      const out = await tbGeminiPage({ pageNo: ${pno}, printedPage: null, id: 'batch20-${pno}' }, {}, dataUrl, {
        onStatus: (s, m) => { window.__ST.push([s, m]); },
        timeoutMs: ${TIMEOUT}
      });
      return { raw: out.raw, usage: out.usage, model: out.model, attempts: out.attempts,
        elapsedMs: out.elapsedMs, pageType: out.pageType, finishReason: out.finishReason,
        parsed: out.parsed, statuses: window.__ST };
    })()`);
  } catch (e) {
    r = { __err: String(e.message).slice(0, 1200) };
  }
  const wallMs = Date.now() - t0;
  ranThisProcess++;
  const stem = `p${PAD(pno)}`;
  if (r.__err) {
    fs.writeFileSync(path.join(OUT, `${stem}.error.txt`), r.__err);
    manifest.pages[String(pno)] = {
      page: pno, status: 'FAIL', error: r.__err, wallMs, elapsedMs: wallMs,
      imageSha256: injected.sha, at: new Date().toISOString(),
    };
    console.log(`  FAIL p${pno} ${wallMs}ms ${r.__err.slice(0, 160)}`);
  } else {
    // 1) 原始模型返回（落盘为 API 形态，便于复算）
    fs.writeFileSync(path.join(OUT, `${stem}.response.json`), JSON.stringify({
      candidates: [{ content: { parts: [{ text: r.raw }] }, finishReason: r.finishReason }],
      usageMetadata: r.usage,
    }, null, 1));
    // 2) 原始模型文本
    fs.writeFileSync(path.join(OUT, `${stem}.model-text.txt`), r.raw || '');
    // 3) 应用解析后的结构化数据
    fs.writeFileSync(path.join(OUT, `${stem}.app-parsed.json`), JSON.stringify(r.parsed, null, 1));
    const entryCount = (r.parsed?.entries || []).length;
    const retries = Math.max(0, (+r.attempts || 1) - 1);
    manifest.pages[String(pno)] = {
      page: pno, status: 'PASS', model: r.model, pageType: r.pageType,
      entryCount, attempts: r.attempts, retries,
      elapsedMs: r.elapsedMs, wallMs, usage: sumUsage(r.usage),
      finishReason: r.finishReason, imageSha256: injected.sha,
      duplicatesMerged: r.parsed?.duplicatesMerged ?? null,
      contextKept: r.parsed?.contextKept ?? null,
      rawEntryCount: r.parsed?.rawEntryCount ?? null,
      rejected: (r.parsed?.rejected || []).length,
      tocCount: (r.parsed?.toc || []).length,
      continuation: r.parsed?.continuation || null,
      at: new Date().toISOString(),
    };
    console.log(`  PASS p${pno} pageType=${r.pageType} 词条=${entryCount} attempts=${r.attempts} ${wallMs}ms tokens=${r.usage?.totalTokenCount ?? '?'}`);
  }
  saveManifest();
  if (GAP_MS) await sleep(GAP_MS);
}

manifest.runAt = manifest.runAt || new Date().toISOString();
saveManifest();
const done = Object.values(manifest.pages).filter(x => x.status === 'PASS').length;
const fail = Object.values(manifest.pages).filter(x => x.status === 'FAIL' || x.status === 'MISSING_IMAGE').length;
const seen = pages.filter(p => manifest.pages[String(p)]?.status === 'PASS').length;
console.log(`\n=== BATCH20 RUN === 本进程处理 ${ranThisProcess} 页；manifest 累计 PASS=${done} FAIL=${fail}；本批目标 ${pages.length} 页已 PASS ${seen}`);
if (errs.length) console.log('PAGE-ERRORS', errs.slice(0, 3));
await ev(`sessionStorage.removeItem('evlab.key.gemini'); 1`);
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
