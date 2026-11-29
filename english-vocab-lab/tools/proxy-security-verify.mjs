import os from 'os';

/* 本地代理安全检查：只针对本机 127.0.0.1:8790，不读取 Key。 */
const BASE = 'http://127.0.0.1:8790';
const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 240)); };
const timeoutFetch = async (url, opt = {}, ms = 2500) => {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { return await fetch(url, { ...opt, signal: c.signal }); } finally { clearTimeout(t); }
};

const health = await (await fetch(BASE + '/health')).json();
ck('1. 只监听 127.0.0.1（health 明确 host，且不含 Key）',
  health.ok && health.host === '127.0.0.1' && !JSON.stringify(health).includes('sk-') && health.hasKey === true,
  health);

const rNull = await fetch(BASE + '/v1/models', { headers: { Origin: 'null' } });
ck('2. file://（Origin: null）允许访问', rNull.status === 200, { status: rNull.status });

const rEvil = await fetch(BASE + '/v1/models', { headers: { Origin: 'https://evil.example' } });
ck('3. 非 file:// 网页来源被拒绝（403）', rEvil.status === 403, { status: rEvil.status, body: (await rEvil.text()).slice(0, 120) });

const rPath = await fetch(BASE + '/v1/unknown');
ck('4. 路径白名单：未知路径 404', rPath.status === 404, { status: rPath.status });

const rMethod = await fetch(BASE + '/v1/chat/completions', { method: 'GET' });
ck('5. 方法限制：GET chat/completions 405', rMethod.status === 405, { status: rMethod.status });

const rText = await fetch(BASE + '/v1/chat/completions', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ model: 'deepseek-ai/DeepSeek-V4-Flash', max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] })
});
ck('6. 模型白名单：纯文本模型被拒绝（403）', rText.status === 403, { status: rText.status, body: (await rText.text()).slice(0, 160) });

const big = 'x'.repeat(13 * 1024 * 1024);
let bigStatus = 0, bigErr = '';
try {
  const rBig = await timeoutFetch(BASE + '/v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'Qwen/Qwen3-VL-8B-Instruct', messages: [], pad: big })
  }, 8000);
  bigStatus = rBig.status;
} catch (e) { bigErr = e.message; }
ck('7. 请求体大小限制（>12MB 被拒绝/断开）', bigStatus === 413 || /abort|reset|fetch failed/i.test(bigErr), { status: bigStatus, error: bigErr });

let lanOk = false, lanErr = '';
try {
  const ips = Object.values(os.networkInterfaces()).flat().filter(x => x && x.family === 'IPv4' && !x.internal).map(x => x.address);
  if (ips.length) {
    const r = await timeoutFetch(`http://${ips[0]}:8790/health`, {}, 2000);
    lanOk = r.ok;
  }
} catch (e) { lanErr = e.message; }
ck('8. 局域网地址不可访问（不暴露到 0.0.0.0）', lanOk === false, { lanOk, lanErr });

const pass = checks.filter(c => c.ok).length;
console.log(`\nPROXY SECURITY passed ${pass} failed ${checks.length - pass} total ${checks.length}`);
const fs = await import('fs');
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/sf-real/proxy-security.json', JSON.stringify({ checks, pass, total: checks.length, health }, null, 1));
process.exit(pass === checks.length ? 0 : 1);
