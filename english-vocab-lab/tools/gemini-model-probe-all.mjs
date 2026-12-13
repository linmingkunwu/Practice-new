import { spawn } from 'child_process';

/* 逐个探测候选 Gemini 模型：真实 96×96 图片调用，记录 HTTP/耗时。
 * 只为选出「此刻真的能用」的模型，不做质量评价。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9505, PROFILE = 'E:/Git/english-vocab-lab/p-gm-probe';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const KEY_FILE = 'C:/Users/琳珉琨琸/Desktop/重要/google dictation.txt'.replace('琳珉琨琸', '琳珉琨珸');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CANDS = (process.env.CANDS || 'gemini-3.8-flash,gemini-3.7-flash,gemini-3.6-flash,gemini-3.5-flash,gemini-3.5-flash-lite,gemini-2.5-flash-lite,gemini-4-argon,gemini-4-carbon,gemini-4-hydrogen,gemini-4-neon').split(',');

const c = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });

(async () => {
  for (let i = 0; i < 90; i++) { try { const r = await fetch('http://127.0.0.1:' + PORT + '/json/version'); if (r.ok) break; } catch (e) { } await sleep(250); }
  const t = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const pg = t.find(x => x.type === 'page');
  const ws = new WebSocket(pg.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0, pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
  const send = (me, pa = {}) => new Promise((r, j) => { const i = ++id; pend.set(i, { resolve: r, reject: j }); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };

  await send('Runtime.enable');
  await send('Page.navigate', { url: APP });
  await sleep(3500);

  const out = await ev(`(async()=>{
    const kt=await (await fetch('file:///'+encodeURI(${JSON.stringify(KEY_FILE)}))).text();
    const m=kt.match(/[A-Za-z0-9._-]{30,}/); if(!m) return {error:'no key'};
    KeyStore.set('gemini', m[0]);
    const out=[];
    for(const model of ${JSON.stringify(CANDS)}){
      const r=await geminiProbeModel(model,{image:true});
      out.push({model,ok:!!r.ok,http:r.http,ms:r.elapsedMs,text:r.text||'',err:(r.error||'').slice(0,80)});
    }
    return {out};
  })()`);
  console.log(JSON.stringify(out, null, 1));
  try { await send('Browser.close'); } catch (e) { } c.kill(); process.exit(0);
})();
