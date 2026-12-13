import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9772, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [366, 367, 368, 369, 370, 371, 372, 373, 374, 375];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
  '366|hush': { pos: 'vt. / vi. / n.', meaning: 'vt. 使沉默，使安静 vi. 安静 n. 沉默，安静' },
  '366|muffle': { meaning: '①抑住(声音)，使(声音)减小 ②蒙住(头部或眼睛)，裹住' },
  '366|shudder': { meaning: '①抽动，战栗 ②(交通工具、机器等)剧烈震动，颤动' },
  '366|tickle': { meaning: '①胳肢，呵痒 ②使愉悦' },
  '367|buoy': { pos: 'n. / vt.', meaning: 'n. 浮标 vt. ①使浮着 ②鼓励' },
  '367|daze': { pos: 'vt. / n.', meaning: 'vt. ①使发昏 ②使眼花缭乱 n. 迷乱，恍惚' },
  '367|slam': { pos: 'vt. / vi. / n.', meaning: 'vt. ①砰地关闭(门或窗) ②砰地放下 ③猛烈抨击 vi. ①(门、窗等)砰地关上 ②猛烈撞击 n. 砰的一声' },
  '367|lumber': { pos: 'vi. / n.', meaning: 'vi. 缓慢而笨拙地移动 n. ①木材[同timber] ②无用杂物' },
  '367|pluck': { pos: 'vt. / vi.', meaning: 'vt. ①拔下，扯下 ②拨(弦) ③采，摘 vi. 拉，拽' },
  '367|bluff': { pos: 'v. / n. / a.', meaning: 'v. 虚张声势，欺骗 n. 虚张声势，吓唬 a. 坦率的，粗率的' },
  '367|puff': { pos: 'v. / n.', meaning: 'v. ①喘气 ②吸(烟等) n. ①(烟、气等的)一缕 ②吸，抽(烟) ③松饼' },
  '368|thaw': { pos: 'v. / n.', meaning: 'v. ①(冷冻食品)解冻 ②(冰、雪)融化 ③(态度)变得温和 n. 解冻(期)，融雪(期)' },
  '368|ripple': { pos: 'v. / n.', meaning: 'v. ①使起涟漪 ②发出潺潺声 n. ①涟漪 ②水的潺潺声' },
  '368|twinkle': { pos: 'vi. / n.', meaning: 'vi. ①闪烁 ②闪亮 n. 闪烁；闪亮' },
  '368|moor': { pos: 'n. / v.', meaning: 'n. 荒野，旷野 v. (使)停泊[同anchor]' },
  '368|pasture': { pos: 'n. / vt. / vi.', meaning: 'n. ①牧场 ②牧草 vt. 放牧 vi. 吃草' },
  '368|gorge': { pos: 'n. / vt.', meaning: 'n. 峡谷 vt. 吞吃，填饱' },
  '368|revitalize': { phonetic: '/riːˈvaɪtəlaɪz/' },
  '368|straighten': { meaning: '①(使)挺直 ②整理 ③使好转，纠正' },
  '369|preface': { pos: 'n. / vt.', meaning: 'n. 前言，序 vt. ①给…作序 ②作为…的开始，作为…的开场白' },
  '369|chronicle': { pos: 'n. / vt.', meaning: 'n. 编年史 vt. 把…载入编年史' },
  '369|sarcastic': { phonetic: '/sɑːˈkæstɪk/' },
  '369|satire': { meaning: '①讥讽，讽刺 ②讽刺作品' },
  '369|tick': { pos: 'n. / vi. / vt.', meaning: 'n. ①滴答声 ②勾号 vi. 作滴答声 vt. 用记号标出' },
  '369|audit': { pos: 'vt. / n.', meaning: 'vt. 查(账等)，审计 n. 查账，审计' },
  '369|embargo': { pos: 'vt. / n.', meaning: 'vt. 对…实行禁运 n. 禁运；禁止(通商)' },
  '369|dock': { pos: 'n. / v.', meaning: 'n. ①码头 ②被告席 v. ①使(船)靠码头 ②减少，扣除 ③(宇宙飞行器)在外层空间对接' },
  '369|annul': { meaning: '①宣告(婚姻、契约等)无效 ②废除' },
  '370|legacy': { meaning: '①遗产[同inheritance] ②遗留问题，后遗症' },
  '370|overrule': { phonetic: '/ˌəʊvəˈruːl/' },
  '370|loaf': { pos: 'n. / vi.', meaning: 'n. 一条面包 vi. 闲逛' },
  '370|flake': { pos: 'n. / vi.', meaning: 'n. 小薄片 vi. 一片片地落下' },
  '370|mint': { pos: 'n. / a.', meaning: 'n. ①铸币厂 ②(非正式)巨款 ③薄荷；薄荷糖 a. 崭新的' },
  '370|prune': { pos: 'vt. / n.', meaning: 'vt. ①修剪 ②删除 n. 梅干，李脯' },
  '370|sour': { phonetic: '/ˈsaʊə/', pos: 'a. / v.', meaning: 'a. ①酸的[反sweet] ②馊的 ③乖戾的 v. ①(使)变酸 ②(使)变得乖戾' },
  '370|crab': { phonetic: '/kræb/', pos: 'n. / vi.', meaning: 'n. 螃蟹 vi. 抱怨' },
  '370|spawn': { pos: 'v. / n.', meaning: 'v. ①产卵 ②大量生产 n. (鱼、蛙等的)卵' },
  '370|zigzag': { pos: 'n. / a. / vi.', meaning: 'n. 之字形线条(小径等) a. 之字形的 vi. 作之字形行进' },
  '371|dot': { pos: 'n. / vt.', meaning: 'n. 点，小圆点 vt. ①打点于 ②点缀' },
  '371|brim': { pos: 'n. / vi.', meaning: 'n. ①边，缘 ②帽檐 vi. 充满，充盈' },
  '371|skip': { pos: 'v. / n.', meaning: 'v. ①轻快地跳 ②跳绳 ③略去 n. 跳，蹦跳' },
  '371|dart': { pos: 'n. / vi. / vt.', meaning: 'n. ①飞镖 ②猛冲 vi. 猛冲 vt. 投掷' },
  '371|crown': { pos: 'n. / vt.', meaning: 'n. ①王冠；王权 ②(帽子、头或山的)顶部 vt. ①为…加冕 ②使圆满完成' },
  '371|marshal': { pos: 'n. / vt.', meaning: 'n. (陆军或空军的)元帅 vt. ①整理 ②组织，引领 ③集结，组织力量' },
  '371|bandage': { pos: 'n. / vt.', meaning: 'n. 绷带 vt. 用绷带绑扎' },
  '371|dynamite': { pos: 'n. / vt.', meaning: 'n. ①炸药 ②轰动一时的人(或物)，令人兴奋 vt. 炸毁' },
  '371|enlist': { meaning: '①(使)入伍 ②得到，获得' },
  '372|skirmish': { phonetic: '/ˈskɜːmɪʃ/', pos: 'n. / vi.', meaning: 'n. ①小规模战斗 ②小争论，小争执 vi. 进行小规模战斗；小争论' },
  '372|ration': { phonetic: '/ˈræʃən/', pos: 'n. / vt.', meaning: 'n. ①定量配给 ②[pl.]口粮配给 vt. 定量配给' },
  '372|buffet': { phonetic: '/ˈbʌfɪt/ vt.；/ˈbʊfeɪ/ n.', meaning: 'vt. ①猛烈袭击，猛烈冲击 ②打击 n. 自助餐' },
  '372|dodge': { phonetic: '/dɒdʒ/', pos: 'v. / n.', meaning: 'v. ①躲开 ②逃避(责任等) n. ①躲闪 ②伎俩' },
  '372|subdue': { phonetic: '/səbˈdjuː/' },
  '372|annex': { phonetic: '/əˈneks/', meaning: '吞并，兼并' },
  '372|vacate': { phonetic: '/vəˈkeɪt/', meaning: '空出，让出' },
  '372|spy': { phonetic: '/spaɪ/', pos: 'n. / vi. / vt.', meaning: 'n. 间谍；秘密监视者 vi. ①从事间谍活动 ②秘密监视 vt. 发现[同spot]' },
  '373|foil': { phonetic: '/fɔɪl/', pos: 'n. / vt.', meaning: 'n. ①箔，金属薄片 ②陪衬，衬托 vt. 使挫败' },
  '373|plunder': { pos: 'vt. / n.', meaning: 'vt. 掠夺，抢劫 n. 掠夺(物)' },
  '373|handcuff': { pos: 'n. / vt.', meaning: 'n. [pl.]手铐 vt. ①给…戴上手铐 ②束缚，限制' },
  '373|slander': { pos: 'vt. / n.', meaning: 'vt. 诽谤，诋毁 n. 诽谤，诋毁' },
  '373|smear': { pos: 'vt. / n.', meaning: 'vt. ①涂，抹 ②弄脏 ③诋毁 n. ①污迹 ②污蔑' },
  '373|hawk': { pos: 'n. / vt.', meaning: 'n. ①鹰 ②鹰派人物 vt. 沿街叫卖' },
  '373|buck': { pos: 'n. / v.', meaning: 'n. 雄鹿；雄兔 v. ①猛然弓背跃起 ②抵抗' },
  '373|bug': { pos: 'n. / vt.', meaning: 'n. ①小虫 ②病菌 ③窃听器 ④故障 vt. ①装窃听器 ②打搅，使厌烦，纠缠' },
  '373|bust': { pos: 'n. / a.', meaning: 'n. ①半身雕塑像 ②(妇女的)胸部 a. 破产的' },
  '374|pore': { pos: 'n. / vi.', meaning: 'n. 毛孔 vi. 深思熟虑，细心研读' },
  '374|gum': { pos: 'n. / vt.', meaning: 'n. ①齿龈 ②口香糖 ③树胶 vt. 用胶粘住' },
  '374|lap': { pos: 'n. / v.', meaning: 'n. ①膝部 ②(跑道或赛道的)一圈 v. ①舔食 ②(波浪等)拍打(声)' },
  '374|palm': { pos: 'n. / vt.', meaning: 'n. ①棕榈树 ②手掌 vt. 把…藏在手心' },
  '374|herald': { pos: 'vt. / n.', meaning: 'vt. 预示…的来临 n. ①先驱 ②预兆' },
  '374|throng': { pos: 'n. / vi.', meaning: 'n. 群，群众[同crowd] vi. 群集，蜂拥' },
  '374|tramp': { pos: 'v. / n.', meaning: 'v. ①用沉重的脚步走 ②跋涉 n. ①流浪者 ②沉重的脚步声' },
  '374|knot': { pos: 'n. / vt.', meaning: 'n. ①(绳等的)结；木头上的节瘤 ②一小群聚在一起的人 vt. 在…上打结[同tie]' },
  '375|sponge': { pos: 'n. / vt.', meaning: 'n. 海绵 vt. 用海绵等擦拭或吸收' },
  '375|peg': { pos: 'n. / vt.', meaning: 'n. 木栓，挂物钉 vt. 把…钉牢，用钉(或桩等)固定' },
  '375|mill': { pos: 'n. / vt.', meaning: 'n. ①碾磨机，磨坊 ②工厂 vt. 碾磨' },
  '375|scoop': { pos: 'n. / vt.', meaning: 'n. ①勺子 ②抢先报道的新闻 vt. ①舀出 ②抢在(对手等)之前报道新闻' },
  '375|stall': { pos: 'n. / vi. / vt.', meaning: 'n. ①摊位，货摊 ②畜舍，厩 ③(发动机的)熄火 ④[pl.]戏院正厅的前排座位 vi. ①熄火 ②拖延 vt. 使停止转动' },
  '375|slant': { pos: 'v. / n.', meaning: 'v. ①倾斜 ②有倾向性地报道 n. ①斜线，斜面 ②(倾向性的)观点，意见' }
};

async function RUN(payload) {
  const { fix, pages, apply, by } = payload;
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const fixes = [];
  for (const e of es) {
    const k = e.pageNo + '|' + String(e.word || '').toLowerCase();
    const f = fix[k]; if (!f) continue;
    if (e.verifiedBy === 'user') { fixes.push({ page: e.pageNo, word: e.word, skipped: 'verifiedBy=user' }); continue; }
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
      id: 'pagebatch:36:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P366-P375 逐页对照原图：先修正字段，再整页升级 verified', pages,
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
    fs.writeFileSync(`${DIR}/p1-page-batch36-${apply ? 'apply' : 'dry'}-2026-12-10.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, detail: out.fixes, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
