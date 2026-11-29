#!/usr/bin/env node
/* 硅基流动本地代理（零依赖）
 *
 * 用途：file:// 页面被 CORS 拦截，或不想把 Key 放进浏览器时，
 * 由本机进程持有 Key，页面只访问 http://127.0.0.1:<PORT>。
 *
 * 启动（真实）：
 *   SILICONFLOW_API_KEY=sk-xxx node tools/siliconflow-proxy.mjs
 * 自定义端口 / 端点：
 *   PROXY_PORT=8790 SILICONFLOW_BASE=https://api.siliconflow.cn/v1 node tools/siliconflow-proxy.mjs
 *
 * 仅用于联调（不访问真实服务，返回固定 mock，页面会标注 mock）：
 *   SILICONFLOW_MOCK=1 node tools/siliconflow-proxy.mjs
 *
 * 安全：Key 只从环境变量读取，不写入任何文件，不打印明文。
 */
import http from 'http';
import https from 'https';
import { URL } from 'url';

const PORT = Number(process.env.PROXY_PORT || 8790);
const BASE = (process.env.SILICONFLOW_BASE || 'https://api.siliconflow.cn/v1').replace(/\/+$/, '');
const KEY = process.env.SILICONFLOW_API_KEY || '';
const MOCK = process.env.SILICONFLOW_MOCK === '1';
const TIMEOUT = Number(process.env.PROXY_TIMEOUT_MS || 120000);
const MAX_BODY = Number(process.env.PROXY_MAX_BODY || 12 * 1024 * 1024);
const RATE_PER_MIN = Number(process.env.PROXY_RATE_PER_MIN || 30);
const ALLOWED_MODELS = (process.env.SILICONFLOW_ALLOWED_MODELS || '').split(',').map(s => s.trim()).filter(Boolean);

const stats = { requests: 0, models: 0, chat: 0, blocked: 0, mock: MOCK, startedAt: Date.now(), lastAt: 0, lastStatus: 0 };
let winStart = Date.now(), winCount = 0;

/* 只接受 file://（Origin: null）或无 Origin 的本机调用；其他网页来源一律拒绝 */
function corsFor(req) {
  const o = req.headers.origin;
  const base = {
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    'X-Content-Type-Options': 'nosniff',
    'Vary': 'Origin'
  };
  if (!o) return base;
  /* Chromium 对 file:// 可能发 Origin: null，也可能发 Origin: file://；
   * 两者都只代表本机文件页面，其他网页来源一律拒绝。 */
  if (o === 'null' || o === 'file://') return { ...base, 'Access-Control-Allow-Origin': o };
  return null;
}
/* 模型白名单：显式列表优先；否则只允许名字里带视觉能力的模型，纯文本模型一律拒绝 */
function modelAllowed(m) {
  if (!m) return false;
  if (ALLOWED_MODELS.length) return ALLOWED_MODELS.includes(m);
  return /(vl|vision|multimodal|omni|ocr|dots)/i.test(m);
}
function rateLimited() {
  const now = Date.now();
  if (now - winStart > 60000) { winStart = now; winCount = 0; }
  winCount++;
  return winCount > RATE_PER_MIN;
}
function send(res, status, obj, cors) {
  const body = JSON.stringify(obj);
  const h = { ...(cors || {}), 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) };
  res.writeHead(status, h);
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', c => { raw += c; if (raw.length > MAX_BODY) { reject(new Error('request body too large (limit ' + MAX_BODY + ')')); req.destroy(); } });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const cors = corsFor(req);
  if (!cors) {
    stats.blocked++;
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify({ error: { message: 'Origin not allowed: 只接受 file://（Origin: null 或 file://）或本机无 Origin 请求' } }));
    return;
  }
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  stats.requests++; stats.lastAt = Date.now();

  if (u.pathname === '/health') {
    return send(res, 200, {
      ok: true, mock: MOCK, hasKey: !!KEY, base: BASE, port: PORT,
      host: '127.0.0.1', allowedModels: ALLOWED_MODELS.length ? ALLOWED_MODELS : 'vision-pattern-only',
      ratePerMin: RATE_PER_MIN, maxBody: MAX_BODY, stats,
      note: MOCK ? 'mock 模式：不访问真实硅基流动，仅用于联调' : (KEY ? '真实转发模式' : '未设置 SILICONFLOW_API_KEY，真实转发会失败')
    }, cors);
  }
  if (u.pathname === '/__stats') {
    const out = { ...stats };
    if (u.searchParams.get('reset') === '1') { stats.requests = 0; stats.models = 0; stats.chat = 0; stats.blocked = 0; }
    return send(res, 200, out, cors);
  }

  const isModels = u.pathname === '/v1/models';
  const isChat = u.pathname === '/v1/chat/completions';
  if (!isModels && !isChat) return send(res, 404, { error: { message: 'not found: ' + u.pathname } }, cors);
  if (isModels && req.method !== 'GET') return send(res, 405, { error: { message: 'models: GET only' } }, cors);
  if (isChat && req.method !== 'POST') return send(res, 405, { error: { message: 'chat/completions: POST only' } }, cors);
  if (rateLimited()) {
    stats.blocked++;
    return send(res, 429, { error: { message: '代理本地限流：每分钟最多 ' + RATE_PER_MIN + ' 次（防止重试无限产生费用）' } }, cors);
  }

  if (MOCK) {
    if (isModels) {
      stats.models++;
      return send(res, 200, { object: 'list', data: [
        { id: 'mock-vl-small', object: 'model' },
        { id: 'mock-text-only', object: 'model' }
      ] }, cors);
    }
    let body = {};
    try { body = JSON.parse(await readBody(req) || '{}'); } catch (e) { }
    const model = body.model || 'mock-vl-small';
    if (!modelAllowed(model)) {
      stats.blocked++;
      return send(res, 403, { error: { message: '模型不在允许列表：' + model } }, cors);
    }
    stats.chat++;
    const content = JSON.stringify({
      pages: [{ pageNumber: 1, items: [
        { questionNumber: 1, recognizedText: 'mock-answer-one', confidence: 0.91, uncertainCharacters: [], alternatives: [], needsReview: false },
        { questionNumber: 2, recognizedText: 'mock-answer-two', confidence: 0.42, uncertainCharacters: ['o'], alternatives: ['a'], needsReview: true }
      ] }]
    });
    return send(res, 200, {
      id: 'chatcmpl-mock', object: 'chat.completion', model,
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 80, completion_tokens: 40, total_tokens: 120 },
      _mock: true
    }, cors);
  }

  if (!KEY) {
    return send(res, 500, { error: { message: 'SILICONFLOW_API_KEY 未设置：请用环境变量提供，代理不会把 Key 写到文件里' } }, cors);
  }

  const target = BASE + (isModels ? '/models' : '/chat/completions');
  let body = '';
  if (isChat) {
    try { body = await readBody(req); } catch (e) { return send(res, 413, { error: { message: e.message } }, cors); }
    let parsed = null;
    try { parsed = JSON.parse(body || '{}'); } catch (e) { return send(res, 400, { error: { message: '请求体不是合法 JSON' } }, cors); }
    if (!parsed || !Array.isArray(parsed.messages)) {
      return send(res, 400, { error: { message: '缺少 messages 数组' } }, cors);
    }
    if (!modelAllowed(parsed.model)) {
      stats.blocked++;
      return send(res, 403, { error: { message: '模型不被允许：' + String(parsed.model || '(空)') + '。不在显式允许列表，或不是可聊天的视觉模型。' } }, cors);
    }
  }
  const t = new URL(target);
  const lib = t.protocol === 'https:' ? https : http;
  const up = lib.request({
    protocol: t.protocol, hostname: t.hostname, port: t.port || (t.protocol === 'https:' ? 443 : 80),
    path: t.pathname + t.search, method: req.method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + KEY,
      'Content-Length': Buffer.byteLength(body || '')
    },
    timeout: TIMEOUT
  }, (r) => {
    let data = '';
    r.on('data', c => { data += c; });
    r.on('end', () => {
      stats.lastStatus = r.statusCode;
      if (isModels) stats.models++; else stats.chat++;
      res.writeHead(r.statusCode || 502, { ...cors, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(data);
    });
  });
  up.on('timeout', () => { up.destroy(new Error('上游超时')); });
  up.on('error', (e) => send(res, 502, { error: { message: '代理转发失败：' + e.message } }, cors));
  if (isChat) up.write(body);
  up.end();
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[siliconflow-proxy] listening http://127.0.0.1:${PORT}`);
  console.log(`[siliconflow-proxy] mode=${MOCK ? 'MOCK(不访问真实服务)' : 'REAL'} base=${BASE} key=${KEY ? '已设置(****' + KEY.slice(-4) + ')' : '未设置'}`);
  console.log('[siliconflow-proxy] routes: GET /v1/models, POST /v1/chat/completions, GET /health, GET /__stats');
});
