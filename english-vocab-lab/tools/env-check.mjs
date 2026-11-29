import fs from 'fs';
const PORT = process.env.CDP_PORT || '9450';
const MODE = process.env.MODE || 'http';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const events = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
  else if (m.method) events.push(m);
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await sleep(2600);
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
const errs = [];
function drain() {
  for (const e of events) {
    if (e.method === 'Runtime.exceptionThrown') errs.push(e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails?.text || 'exception');
    if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') errs.push(e.params.args.map(a => a.value || a.description || '').join(' '));
    if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') errs.push(e.params.entry.text);
  }
  events.length = 0;
}
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : '| ' + String(detail).slice(0, 300)); };

const env = await ev(`({protocol:location.protocol, loaded:STATE.loaded, fallback:DB.fallback, words:STATE.words.length, stores:DB.db?Array.from(DB.db.objectStoreNames):[], version:DB.db?DB.db.version:0, voices:window.speechSynthesis?speechSynthesis.getVoices().filter(v=>/^en/i.test(v.lang)).length:0})`);
console.log('   ENV', JSON.stringify(env));
check('页面在目标协议下正常启动', env.loaded && env.words >= 30, JSON.stringify(env));
check('IndexedDB 已启用且结构为 v2', !env.fallback && env.version === 2 && env.stores.includes('textbooks') && env.stores.includes('bookimages'), JSON.stringify(env));
check('英语语音可用', env.voices > 0, env.voices);

if (MODE === 'migrate') {
  const seeded = await ev(`(async()=>{
    DB.db.close();
    await new Promise((res,rej)=>{ const r=indexedDB.deleteDatabase('evlab-db'); r.onsuccess=()=>res(); r.onerror=()=>rej(r.error); r.onblocked=()=>res(); });
    const db = await new Promise((res,rej)=>{ const r=indexedDB.open('evlab-db',1); r.onupgradeneeded=e=>{ const d=e.target.result; if(!d.objectStoreNames.contains('words')) d.createObjectStore('words',{keyPath:'id'}); if(!d.objectStoreNames.contains('meta')) d.createObjectStore('meta',{keyPath:'id'}); }; r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); });
    await new Promise((res,rej)=>{ const tx=db.transaction('words','readwrite'); tx.objectStore('words').put({id:'w-legacy',word:'legacyword',meaning:'旧版本数据',pos:'n.',phonetic:'',category:[],examples:[],collocations:[],synonyms:[],antonyms:[],derivatives:[],senses:[],errors:[],tags:[],difficulty:'基础',status:'new',stats:{seen:0,correct:0,wrong:0,streak:0,lastAt:0}}); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); });
    db.close();
    return true;
  })()`);
  check('构造 v1 旧库完成', seeded);
  await send('Page.reload', {}); await sleep(2800);
  const after = await ev(`(async()=>{
    const legacy=STATE.words.find(w=>w.id==='w-legacy');
    return {loaded:STATE.loaded, version:DB.db?DB.db.version:0, legacy:!!legacy, meaning:legacy?.meaning, stores:DB.db?Array.from(DB.db.objectStoreNames):[], words:STATE.words.length};
  })()`);
  console.log('   MIGRATE', JSON.stringify(after));
  check('v1→v2 升级保留旧词条', after.loaded && after.legacy && after.meaning === '旧版本数据', JSON.stringify(after));
  check('升级后新增教材与页表', after.version === 2 && after.stores.includes('bookentries') && after.stores.includes('bookjobs'), JSON.stringify(after));
  check('升级不清空其他数据', after.words === 1 && after.legacy, JSON.stringify({words:after.words, legacy:after.legacy}));
  await ev(`(async()=>{await DB.del('words','w-legacy'); return true})()`);
} else {
  const persist = await ev(`(async()=>{
    const w={id:'w-http-check',word:'httpcheck',meaning:'本地服务器持久化',pos:'n.',phonetic:'',category:[],examples:[],collocations:[],synonyms:[],antonyms:[],derivatives:[],senses:[],errors:[],tags:[],difficulty:'基础',status:'new',stats:{seen:0,correct:0,wrong:0,streak:0,lastAt:0}};
    STATE.words.push(w); await DB.put('words',w);
    return true;
  })()`);
  await send('Page.reload', {}); await sleep(2600);
  const after = await ev(`({found:!!STATE.words.find(w=>w.id==='w-http-check'), loaded:STATE.loaded, protocol:location.protocol})`);
  check('HTTP 环境下刷新后数据保留', persist && after.found && after.loaded, JSON.stringify(after));
  await ev(`(async()=>{await DB.del('words','w-http-check'); STATE.words=STATE.words.filter(w=>w.id!=='w-http-check'); return true})()`);
}

drain();
const failed = results.filter(r => !r.ok);
console.log('\n===== ENV SUMMARY =====');
console.log('mode', MODE, 'total', results.length, 'passed', results.length - failed.length, 'failed', failed.length);
if (errs.length) console.log('ERRORS', errs.slice(0, 6));
fs.writeFileSync(`E:/Git/english-vocab-lab/test-shots/env-${MODE}.json`, JSON.stringify({ env, results, errs }, null, 2));
try { await send('Browser.close'); } catch (e) { }
process.exit(failed.length ? 2 : 0);
