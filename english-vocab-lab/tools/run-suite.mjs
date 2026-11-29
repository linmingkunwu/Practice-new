import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const tests = process.argv.slice(2);
const list = tests.length ? tests : ['audit', 'audit2', 'audit5', 'tb-e2e', 'tb-ui', 'layout', 'env-check'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'evl-suite-'));

async function waitPort(port, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) return true;
    } catch (e) { }
    await sleep(250);
  }
  return false;
}

const summary = [];
for (let i = 0; i < list.length; i++) {
  const name = list[i];
  const port = 9410 + i;
  const profile = path.join(root, 'p' + port);
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files',
    'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'
  ], { stdio: 'ignore' });
  const up = await waitPort(port);
  let status = -1, out = '', err = '';
  if (up) {
    const r = spawnSync('node', [`tools/${name}.mjs`], {
      cwd: 'E:/Git/english-vocab-lab',
      env: { ...process.env, CDP_PORT: String(port) },
      encoding: 'utf8', timeout: +(process.env.SUITE_TIMEOUT_MS || 300000)
    });
    status = r.status; out = r.stdout || ''; err = r.stderr || '';
  } else {
    err = 'CDP port not ready';
  }
  try { chrome.kill(); } catch (e) { }
  const lines = out.split('\n').filter(l => /SUMMARY|^total \d+|passed \d+|failed \d+|PASS 离线|FAIL/.test(l));
  console.log(`\n===== ${name} exit=${status} =====`);
  console.log(lines.slice(-8).join('\n') || out.slice(-600) || err.slice(-400));
  summary.push({ name, status, tail: lines.slice(-4).join(' | ') });
  await sleep(700);
}
console.log('\n===== SUITE SUMMARY =====');
for (const s of summary) console.log(`${s.name}: exit=${s.status} ${s.tail}`);
process.exit(summary.some(s => s.status !== 0) ? 2 : 0);
