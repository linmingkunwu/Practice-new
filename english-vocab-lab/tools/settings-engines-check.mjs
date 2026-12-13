import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

/* 设置页与 OCR 工作台的引擎清单必须一致。
 * 起因：设置页曾硬编码 5 个引擎，漏掉硅基流动，导致「工作台能选、设置页选不到」。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9487);
const PROFILE = process.env.PROFILE || 'E:/Git/english-vocab-lab/p-settings-check';
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const ROOT = 'E:/Git/english-vocab-lab';
const OUT = process.env.OUT || 'test-shots/sf/settings-engines-checks.json';
const RERUN = 'CDP_PORT=9487 node tools/settings-engines-check.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const checks = [];
const ck = (name, ok, detail) => {
  checks.push({ name, ok: !!ok, detail });
  console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 260));
};

(async () => {
  const c = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', URL], { stdio: 'ignore' });

  let ready = false;
  for (let i = 0; i < 90; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { ready = true; break; } } catch (e) { }
    await sleep(250);
  }
  if (!ready) { console.error('CDP not ready'); c.kill(); process.exit(1); }

  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((x) => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0; const pend = new Map(); const errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id; pend.set(i, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: URL });
  await sleep(3600);

  const ui = await ev(`(async()=>{
    location.hash='#/settings';
    await new Promise(r=>setTimeout(r,1100));
    const q=(s)=>document.querySelector(s);
    const sel=document.getElementById('set-ocr-provider');
    const opts=sel?[...sel.options].map(o=>[o.value,o.textContent]):[];
    /* 工作台侧的真实引擎清单：从渲染函数读，而不是另写一份常量 */
    const workbench=[...document.querySelectorAll('[data-ocr-provider]')].map(b=>b.dataset.ocrProvider);
    const cloudHint=[...document.querySelectorAll('.hint')].map(x=>x.textContent).find(t=>t.includes('允许上传图片到云端')||t.includes('关闭后'))||'';
    const sfRow=[...document.querySelectorAll('.row')].find(r=>r.textContent.includes('硅基流动 API Key'));
    const usageTitle=[...document.querySelectorAll('.small.muted')].map(x=>x.textContent).find(t=>t.includes('今日真实调用'))||'';
    sel.value='siliconflow';
    document.getElementById('ocr-settings-save').click();
    await new Promise(r=>setTimeout(r,700));
    const persisted=JSON.parse(localStorage.getItem('evlab.settings.v1')||'{}');
    return {
      opts, workbench, cloudHint, fmt:q('#ocr-usage-breakdown')?q('#ocr-usage-breakdown').textContent:'',
      usageTitle,
      sfRow:{ text: sfRow?sfRow.textContent.replace(/\\s+/g,' ').trim():'', badge: sfRow?sfRow.querySelector('.badge')?.textContent:'', action: sfRow?sfRow.querySelector('button,a')?.textContent.trim():'' },
      saved:persisted.ocrProvider, live:SETTINGS.ocrProvider
    };
  })()`);

  /* 1. 工作台可读到的引擎清单（进入 #/ocr 后再取一次，确保是同一份渲染源） */
  const wb = await ev(`(async()=>{
    location.hash='#/ocr';
    await new Promise(r=>setTimeout(r,1100));
    return [...document.querySelectorAll('[data-ocr-provider]')].map(b=>b.dataset.ocrProvider);
  })()`);

  const opts = ui.opts.map(([v]) => v);
  ck('1. 设置页「默认识别方式」与 OCR 工作台引擎数量一致（6 个）',
    opts.length === 6 && wb.length === 6 && opts.join(',') === wb.join(','),
    { settings: opts, workbench: wb });

  ck('2. 硅基流动出现在设置页下拉框，且含「OpenAI 兼容」说明',
    opts.includes('siliconflow') && /硅基流动/.test((ui.opts.find(([v]) => v === 'siliconflow') || [])[1] || '') && /OpenAI/.test((ui.opts.find(([v]) => v === 'siliconflow') || [])[1] || ''),
    ui.opts.find(([v]) => v === 'siliconflow'));

  ck('3. 选中硅基流动后保存，SETTINGS 与 localStorage 都落到 siliconflow',
    ui.saved === 'siliconflow' && ui.live === 'siliconflow',
    { saved: ui.saved, live: ui.live });

  ck('4. 「当前配置状态」有硅基流动 API Key 行；未配置时给出「去配置」入口',
    !!ui.sfRow.text && /硅基流动 API Key/.test(ui.sfRow.text) && /未填写|经代理|已填写/.test(ui.sfRow.badge) && /去配置|清除/.test(ui.sfRow.action),
    ui.sfRow);

  ck('5. 「允许上传图片到云端」的说明点名硅基流动会被阻止',
    /硅基流动/.test(ui.cloudHint),
    ui.cloudHint.slice(0, 120));

  ck('6. 今日用量按 Gemini / 硅基流动分行显示，不合并成一个无法追溯的数字',
    /今日真实调用/.test(ui.usageTitle) && /Gemini/.test(ui.fmt) && /硅基流动/.test(ui.fmt),
    { title: ui.usageTitle, breakdown: ui.fmt });

  ck('7. 页面无运行时异常', errors.length === 0, errors.slice(0, 3));

  const pass = checks.filter((x) => x.ok).length;
  console.log(`\nSETTINGS-ENGINES SUMMARY passed ${pass} failed ${checks.length - pass} total ${checks.length}`);
  fs.mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, OUT), JSON.stringify({
    at: new Date().toISOString(), rerun: RERUN, checks, pass, total: checks.length, errors: errors.slice(0, 5)
  }, null, 1));

  try { await send('Browser.close'); } catch (e) { }
  c.kill();
  process.exit(pass === checks.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
