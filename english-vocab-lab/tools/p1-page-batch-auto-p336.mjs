import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9760, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const STAMP = process.argv.find(x => x.startsWith('--stamp=')) ? process.argv.find(x => x.startsWith('--stamp=')).split('=')[1] : '2026-12-10';
const PAGES = [326, 327, 328, 329, 330, 331, 332, 333, 334, 335];

/* 第三十三批 P326-P335：逐页对照 2x 原图后确认的修正，只写有原页证据的字段 */
const FIX = {
  /* 跨页回补：riot 的 vi. 在 P326 页首 */
  '325|riot': { pos: 'n. / vi.', meaning: 'n. ①暴乱 ②(色彩,声音等的)极度丰富 vi. 聚众闹事' },

  '326|revolt': { pos: 'vi. / vt. / n.', meaning: 'vi. ①反叛，起义 ②反抗，违抗 vt. 使厌恶 n. 反叛；反抗' },
  '326|whirl': { pos: 'v. / n.', meaning: 'v. ①使旋转，急转 ②发晕 n. ①旋转 ②混乱' },
  '326|safeguard': { pos: 'vt. / n.', meaning: 'vt. 保护，维护 n. 预防措施' },
  '326|deploy': { phonetic: '/dɪˈplɔɪ/' },
  '326|scout': { pos: 'n. / vi. / vt.', meaning: 'n. ①侦察员（或机、舰） ②童子军 vi. 寻找 vt. 侦察' },
  '326|decode': { phonetic: '/ˌdiːˈkəʊd/' },
  '326|disarm': { pos: 'vi. / vt.', meaning: 'vi. 裁减军备 vt. ①解除…的武装 ②使息怒', phonetic: '/dɪsˈɑːm/' },

  '327|clamp': { pos: 'vt. / n.', meaning: 'vt. 夹紧，固定 n. 夹具' },
  '327|banner': { phonetic: '/ˈbænə/' },
  '327|slogan': { phonetic: '/ˈsləʊɡən/' },
  '327|dictate': { phonetic: '/dɪkˈteɪt/; /ˈdɪkteɪt/', meaning: 'v. ①口授 ②命令，强制规定 n. 命令' },
  '327|renounce': { meaning: '①（尤指正式地）放弃所有权 ②与…断绝关系' },
  '327|retreat': { pos: 'vi. / n.', meaning: 'vi. ①撤退 ②退却 n. ①退却，撤退 ②隐匿处' },
  '327|discord': { meaning: '①不合，争论 ②（音乐）不和谐' },
  '327|prolong': { phonetic: '/prəˈlɔːŋ/' },
  '327|sane': { meaning: '①心智健全的 ②明智的，清醒的' },

  '328|sober': { pos: 'a. / vt.', phonetic: '/ˈsəʊbə/', meaning: 'a. ①未醉的，清醒的 ②严肃的 ③（颜色等）素淡的 vt. (~up)(使)醒酒，使清醒' },
  '328|weep': { meaning: '①(为…)哭泣 ②渗出' },
  '328|soothe': { meaning: '①使平静，安慰 ②缓解' },
  '328|choke': { meaning: '①(使)窒息，呛 ②壅满，堵塞' },
  '328|stifle': { phonetic: '/ˈstaɪfl/', meaning: '①使窒息 ②抑制 ③压抑（感情）' },
  '328|chorus': { pos: 'n. / vt.', phonetic: '/ˈkɔːrəs/', meaning: 'n. ①合唱队；合唱 ②副歌 ③齐声 vt. 齐声说' },
  '328|enchant': { meaning: '①用魔法迷惑 ②使入迷' },
  '328|solo': { pos: 'a. / n.', meaning: 'a. 单独的 n. 独奏，独唱，独舞' },

  '329|steer': { pos: 'vt. / vi.', meaning: 'vt. ①驾驶，为…操舵 ②引导 vi. 驾驶' },
  '329|drift': { pos: 'vi. / n.', meaning: 'vi. ①漂流 ②漂泊 n. ①吹积物 ②大意 ③趋势' },
  '329|drizzle': { pos: 'vi. / n.', meaning: 'vi. 下毛毛雨 n. 毛毛雨' },
  '329|dilute': { pos: 'vt. / a.', meaning: 'vt. 稀释，冲淡 a. 稀释的' },

  '330|dissolve': { phonetic: '/dɪˈzɒlv/', pos: 'vi. / vt.', meaning: 'vi. ①溶解 ②变弱，消失 vt. ①使溶解 ②解散' },
  '330|distil(l)': { phonetic: '/dɪˈstɪl/' },
  '330|filter': { pos: 'n. / vt. / vi.', meaning: 'n. 过滤器 vt. 过滤，滤除 vi. ①透过 ②（消息等）走漏' },
  '330|diffuse': { phonetic: '/dɪˈfjuːz/; /dɪˈfjuːs/', meaning: 'v. ①扩散，使弥漫 ②传播 a. ①冗长的 ②弥漫的，四散的' },
  '330|glide': { pos: 'vi. / n.', meaning: 'vi. 滑行 n. 滑行' },
  '330|sin': { pos: 'n. / vi.', meaning: 'n. 罪 vi. 违犯戒律，犯过失' },

  '331|gross': { pos: 'a. / vt.', meaning: 'a. ①总的 ②严重的 ③粗俗的 ④臃肿的 vt. 获得…总收入' },
  '331|discount': { phonetic: '/ˈdɪskaʊnt/; /dɪsˈkaʊnt/' },
  '331|confiscate': { meaning: '没收（私人财产），把…充公' },
  '331|swindle': { pos: 'vt. / n.', meaning: 'vt. 榨取，骗取 n. 诈骗行为' },
  '331|fraud': { meaning: '①欺诈 ②骗子' },

  '332|swell': { pos: 'vi. / vt. / n.', meaning: 'vi. ①肿胀，鼓起 ②增强，增多 vt. 使增强，使增多 n. ①浪涌 ②鼓起 ③增强' },
  '332|default': { pos: 'n. / vi.', meaning: 'n. ①违约 ②弃权 ③(计算机)预设(值)，缺省 vi. 拖欠' },
  '332|discern': { meaning: '①看出，察觉出 ②识别，认出' },
  '332|stray': { pos: 'vi. / a. / n.', meaning: 'vi. ①走失，迷路 ②分心，走神，离题 a. ①迷路的 ②孤立的，零星的 n. 走失的家畜' },
  '332|bond': { pos: 'n. / v.', meaning: 'n. ①联结，联系 ②公债，债券 ③契约，盟约 ④黏结剂 v. 结合' },
  '332|rally': { pos: 'n. / v.', meaning: 'n. ①集会 ②公路汽车赛 v. ①集合 ②恢复（健康等）' },

  '333|congregate': { phonetic: '/ˈkɒŋɡrɪɡeɪt/' },
  '333|grumble': { pos: 'v. / n.', meaning: 'v. 发牢骚，抱怨 n. 牢骚，怨言' },
  '333|grunt': { pos: 'v. / n.', meaning: 'v. ①作呼噜声 ②发哼声 ③咕哝着说出 n. 呼噜声，咕哝' },
  '333|stammer': { pos: 'v. / n.', meaning: 'v. 结巴，口吃 n. 口吃' },
  '333|stutter': { pos: 'v. / n.', meaning: 'v. 结巴 n. 结巴' },
  '333|mutter': { pos: 'v. / n.', meaning: 'v. ①轻声低语 ②小声抱怨 n. 轻声低语，小声抱怨' },
  '333|chatter': { pos: 'vi. / n.', meaning: 'vi. ①喋喋不休 ②啁啾，吱吱叫 ③(牙齿)打颤 n. 喋喋不休；啁啾声；(牙齿)打颤声' },
  '333|commonplace': { pos: 'a. / n.', meaning: 'a. 普通的 n. 寻常的事物' },
  '333|token': { pos: 'n. / a.', meaning: 'n. ①筹码 ②信物，标志 ③礼券 a. 象征性的' },

  '334|sting': { pos: 'vi. / vt. / n.', meaning: 'vi. ①刺，蜇 ②感到刺痛 vt. ①刺，蜇 ②刺痛 ③激怒 n. (昆虫的)螫刺；刺（痛）' },
  '334|sprout': { meaning: '①发芽 ②(up)迅速出现' },
  '334|stern': { pos: 'a. / n.', meaning: 'a. 严厉的 n. 船尾' },
  '334|grim': { meaning: '①糟糕的 ②严肃的，严酷的 ③令人担忧的' },
  '334|salute': { pos: 'vt. / vi. / n.', meaning: 'vt. ①向…致敬 ②赞扬 vi. 致敬，致意 n. 敬礼，致意；鸣礼炮' },
  '334|hail': { pos: 'n. / vi. / vt.', meaning: 'n. ①雹 ②一阵 vi. 下雹 vt. ①招呼 ②喝彩' },
  '334|regime': { phonetic: '/reɪˈʒiːm/' },
  '334|saddle': { pos: 'n. / vt.', meaning: 'n. (马)鞍；车座 vt. ①给…装鞍 ②使承担任务' },

  '335|topple': { meaning: '①摇摇欲坠，使（某物）倒下 ②推翻' },
  '335|disposition': { phonetic: '/ˌdɪspəˈzɪʃən/', meaning: '①性格 ②意向 ③部署，布置' }
};

async function RUN(payload) {
  const { fix, pages, apply, by } = payload;
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const fixes = [];
  for (const e of es) {
    const k = e.pageNo + '|' + String(e.word || '').toLowerCase();
    const f = fix[k]; if (!f) continue;
    const before = {}; const after = {};
    for (const key of Object.keys(f)) {
      before[key] = e[key];
      if (String(e[key] || '') === String(f[key] || '')) continue;
      after[key] = f[key];
    }
    if (!Object.keys(after).length) continue;
    fixes.push({ page: e.pageNo, word: e.word, before, after });
    if (apply) {
      /* 词头拼写修正：词条与主档一起改，避免主档残留错拼 */
      if (after.word) {
        e.word = after.word;
        for (const k of ['normalized', 'norm', 'wordKey']) if (k in e) e[k] = after.word;
        const mw = STATE.words.find(x => x.id === e.masterWordId);
        if (mw) { mw.word = after.word; for (const k of ['normalized', 'norm', 'wordKey']) if (k in mw) mw[k] = after.word; await DB.put('words', mw); }
      }
      Object.assign(e, after); e.updatedAt = Date.now(); await DB.put('bookentries', e);
    }
  }
  let verify = [];
  if (apply) {
    for (const pn of pages) {
      const n = es.filter(e => e.pageNo === pn).length;
      if (!n) { verify.push({ pageNo: pn, verified: 0, skipped: 0, empty: true }); continue; }
      verify.push(await p1PageVerify(B, pn, { by }));
    }
    await DB.put('meta', {
      id: 'pagebatch:33:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P326-P335 逐页对照原图：先修正字段，再整页升级 verified', pages,
      fixCount: fixes.length, verify
    });
  }
  return { apply: !!apply, pages, fixes, verify, by };
}

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg = l.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || l.find(x => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
    const send = (me, pa = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
    const ev = async (x, t = 600000) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4500);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }
    const apply = MODE === 'apply';
    const out = await ev(`(${RUN.toString()})(${JSON.stringify({ fix: FIX, pages: PAGES, apply, by: 'assisted_vision' })})`, 600000);
    fs.writeFileSync(`${DIR}/p1-page-batch-auto-${apply ? 'apply' : 'dry'}-${STAMP}.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
