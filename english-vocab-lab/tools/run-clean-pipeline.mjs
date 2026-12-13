import { spawn, spawnSync } from 'child_process';
import path from 'path';

/* 顺序执行：整改重建 → 数据清洗 → 最终校验 → 队列 UI 冒烟
 * 全部在同一个无头 Chrome 实例 / 同一个 user-data-dir 内完成，
 * 保证 IndexedDB 里的书、清洗批次、操作日志都是同一份真实数据。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9510;
/* 基线可重建：用 BASELINE_PROFILE 指定新目录，即可得到同指纹的干净基线 */
const PROFILE = process.env.BASELINE_PROFILE || 'E:/Git/english-vocab-lab/p-clean-final6';
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', URL
], { stdio: 'ignore' });

let up = false;
for (let i = 0; i < 80; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { up = true; break; } } catch (e) { }
  await sleep(250);
}
if (!up) { console.error('CDP 未就绪'); chrome.kill(); process.exit(1); }

const steps = [
  ['batch20-rectify.mjs', { NO_CLOSE: '1' }],
  ['batch20-clean.mjs', {}],
  ['clean-verify.mjs', {}],
  ['queue-ui.mjs', {}]
];
let failed = 0;
for (const [file, extra] of steps) {
  console.log('\n===== ' + file + ' =====');
  const r = spawnSync('node', [`tools/${file}`], {
    cwd: 'E:/Git/english-vocab-lab',
    env: { ...process.env, CDP_PORT: String(PORT), ...extra },
    encoding: 'utf8', timeout: 420000
  });
  const out = (r.stdout || '') + (r.stderr || '');
  console.log(out.slice(-4500));
  console.log('exit', r.status);
  if (r.status !== 0) { failed++; break; }
}
try { chrome.kill(); } catch (e) { }
console.log('\nPIPELINE', failed ? 'FAILED' : 'OK');
process.exit(failed ? 1 : 0);
