import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9800, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];
const PAGES = [386, 387, 388, 389, 390, 391, 392, 393, 394, 395];

/* 逐页对照原图后确认的修正；只写有证据的字段 */
const FIX = {
 "386|pious": {
  "meaning": "虔诚的;虚伪的"
 },
 "386|compassion": {
  "phonetic": "/kəmˈpæʃən/"
 },
 "386|inert": {
  "phonetic": "/ɪˈnɜːt/"
 },
 "386|inertia": {
  "phonetic": "/ɪˈnɜːʃə/"
 },
 "386|glamo(u)r": {
  "phonetic": "/ˈglæmə/"
 },
 "386|glamo(u)rous": {
  "phonetic": "/ˈglæmərəs/"
 },
 "386|unethical": {
  "phonetic": "/ʌnˈeθɪkəl/"
 },
 "386|thick-skinned": {
  "phonetic": "/ˌθɪkˈskɪnd/"
 },
 "386|shortsighted": {
  "phonetic": "/ˌʃɔːtˈsaɪtɪd/"
 },
 "386|dogged": {
  "phonetic": "/ˈdɒɡɪd/"
 },
 "386|cordial": {
  "phonetic": "/ˈkɔːdiəl/"
 },
 "386|heartfelt": {
  "phonetic": "/ˈhɑːtfelt/"
 },
 "386|manhood": {
  "phonetic": "/ˈmænhʊd/"
 },
 "386|overcast": {
  "phonetic": "/ˈəʊvəkɑːst/"
 },
 "386|miser": {
  "phonetic": "/ˈmaɪzə/",
  "meaning": "守财奴,吝啬鬼"
 },
 "386|kindhearted": {
  "phonetic": "/ˌkaɪndˈhɑːtɪd/"
 },
 "386|tart": {
  "pos": "a. / n.",
  "meaning": "a. 酸的;刻薄的 n. 果馅饼;淫妇"
 },
 "386|vanity": {
  "phonetic": "/ˈvænəti/"
 },
 "386|high-sounding": {
  "phonetic": "/ˌhaɪˈsaʊndɪŋ/"
 },
 "386|high-spirited": {
  "phonetic": "/ˌhaɪˈspɪrɪtɪd/"
 },
 "386|adventurous": {
  "meaning": "富于冒险精神的;充满危险的"
 },
 "386|hysterical": {
  "phonetic": "/hɪˈsterɪkəl/"
 },
 "386|kowtow": {
  "phonetic": "/ˌkaʊˈtaʊ/"
 },
 "386|clamo(u)r": {
  "pos": "n. / v.",
  "meaning": "n. 喧哗 v. 喧嚷;大声呼喊"
 },
 "386|borough": {
  "phonetic": "/ˈbʌrə/"
 },
 "386|outskirts": {
  "phonetic": "/ˈaʊtskɜːts/"
 },
 "386|thoroughfare": {
  "phonetic": "/ˈθʌrəfeə/"
 },
 "386|boulevard": {
  "phonetic": "/ˈbuːləvɑːd/"
 },
 "386|sidewalk": {
  "phonetic": "/ˈsaɪdwɔːk/"
 },
 "386|overcrowd": {
  "phonetic": "/ˌəʊvəˈkraʊd/"
 },
 "387|interchange": {
  "meaning": "v. 互换;交替发生 n. 互换;立体交叉道"
 },
 "387|airhostess": {
  "phonetic": "/ˈeəhəʊstɪs/"
 },
 "387|stewardess": {
  "phonetic": "/ˈstjuːədɪs/"
 },
 "387|seasickness": {
  "phonetic": "/ˈsiːsɪknɪs/"
 },
 "388|slumber": {
  "meaning": "睡眠,沉睡"
 },
 "388|groom": {
  "pos": "n. / v.",
  "meaning": "n. 马夫;新郎 v. 刷洗(马等);梳妆;训练"
 },
 "388|beloved": {
  "pos": "a. / n.",
  "meaning": "a. 为…所爱的;敬爱的 n. 心爱的人"
 },
 "388|singlehood": {
  "phonetic": "/ˌsɪŋɡlˈhʊd/"
 },
 "388|shrill": {
  "pos": "a. / n.",
  "meaning": "a. (指声音)尖锐的 n. 尖叫"
 },
 "388|quack": {
  "pos": "int. / vi. / n.",
  "meaning": "int. 嘎嘎声 vi. 作鸭叫 n. 江湖骗子"
 },
 "388|tinkle": {
  "pos": "n. / v.",
  "meaning": "n. 丁零声;电话通话 v. 发出丁零声"
 },
 "388|durable": {
  "pos": "a. / n.",
  "meaning": "a. 持久的,耐用的 n. [pl.]耐用品"
 },
 "388|waterproof": {
  "pos": "a. / n. / vt.",
  "meaning": "a. 防水的 n. 防水布 vt. 使防水"
 },
 "388|leather": {
  "pos": "n. / a.",
  "meaning": "n. 皮革(制品) a. 皮革的"
 },
 "389|powder": {
  "phonetic": "/ˈpaʊdə/"
 },
 "389|kaleidoscope": {
  "phonetic": "/kəˈlaɪdəskəʊp/"
 },
 "389|towel": {
  "phonetic": "/ˈtaʊəl/"
 },
 "389|pram": {
  "phonetic": "/præm/"
 },
 "389|duty-free": {
  "phonetic": "/ˌdjuːtiˈfriː/"
 },
 "389|sterling": {
  "pos": "a. / n.",
  "meaning": "a. 标准纯度的;优秀的 n. 英国货币"
 },
 "389|freebie": {
  "pos": "n. / a.",
  "meaning": "n. 免费的赠品 a. 免费的"
 },
 "389|voucher": {
  "phonetic": "/ˈvaʊtʃə/"
 },
 "389|checkout": {
  "pos": "n."
 },
 "389|wholesale": {
  "pos": "n. / v. / a. / ad.",
  "meaning": "n./v. 批发 a./ad. 批发(的),大规模(的)"
 },
 "389|livelihood": {
  "phonetic": "/ˈlaɪvlɪhʊd/"
 },
 "389|moonlighting": {
  "phonetic": "/ˈmuːnlaɪtɪŋ/"
 },
 "389|multinational": {
  "pos": "a. / n.",
  "meaning": "a. 多国的 n. 跨国公司"
 },
 "389|cosmetic": {
  "phonetic": "/kɒzˈmetɪk/",
  "pos": "n. / a.",
  "meaning": "n. 化妆品 a. 化妆用的;装点门面的"
 },
 "389|foam": {
  "pos": "n. / v.",
  "meaning": "n. 泡沫,涎沫;泡沫材料 v. 起泡沫;吐白沫"
 },
 "390|hairspray": {
  "phonetic": "/ˈheəspreɪ/"
 },
 "390|pants": {
  "phonetic": "/pænts/"
 },
 "390|gown": {
  "pos": "n. / v.",
  "meaning": "n. 长袍 v. 使穿长袍;使穿礼服"
 },
 "390|robe": {
  "phonetic": "/rəʊb/"
 },
 "390|sweatshirt": {
  "phonetic": "/ˈswetʃɜːt/"
 },
 "390|shorts": {
  "phonetic": "/ʃɔːts/"
 },
 "390|cuff": {
  "pos": "n. / vt.",
  "meaning": "n. 袖口,袖头 vt. 掌击,轻拍"
 },
 "390|hose": {
  "phonetic": "/həʊz/"
 },
 "390|rip": {
  "pos": "v. / n.",
  "meaning": "v. 撕,扯 n. 长裂痕,裂口"
 },
 "390|stud": {
  "pos": "n. / vt.",
  "meaning": "n. 领扣,饰钮;大头钉;种马 vt. 装饰钉于"
 },
 "390|brooch": {
  "phonetic": "/brəʊtʃ/"
 },
 "390|zip": {
  "pos": "n. / v.",
  "meaning": "n. 拉链 v. 拉上(拉链)"
 },
 "390|gloss": {
  "pos": "n. / v.",
  "meaning": "n. 光泽;假象;注解 v. 注解;掩饰"
 },
 "390|fabric": {
  "phonetic": "/ˈfæbrɪk/"
 },
 "390|yarn": {
  "phonetic": "/jɑːn/"
 },
 "390|flannel": {
  "pos": "n. / a.",
  "meaning": "n. 绒布;[pl.]法兰绒衣服 a. 法兰绒的"
 },
 "390|textile": {
  "pos": "n. / a.",
  "meaning": "n. 纺织品 a. 纺织的"
 },
 "390|hem": {
  "pos": "n. / vt.",
  "meaning": "n. (布的)折边 vt. 给…镶边"
 },
 "391|tyrant": {
  "phonetic": "/ˈtaɪərənt/"
 },
 "391|dynasty": {
  "phonetic": "/ˈdaɪnəsti; ˈdɪnəsti/"
 },
 "391|throne": {
  "phonetic": "/θrəʊn/"
 },
 "391|royal": {
  "phonetic": "/ˈrɔɪəl/"
 },
 "391|royalty": {
  "phonetic": "/ˈrɔɪəlti/"
 },
 "391|duke": {
  "phonetic": "/djuːk/"
 },
 "391|knight": {
  "pos": "n. / v.",
  "meaning": "n. 骑士;爵士;(国际象棋中的)马 v. 封…为骑士"
 },
 "391|premier": {
  "pos": "n. / a.",
  "meaning": "n. 首相,总理 a. 首要的"
 },
 "391|sergeant": {
  "phonetic": "/ˈsɑːdʒənt/"
 },
 "391|lieutenant": {
  "phonetic": "/ˈleftenənt/"
 },
 "391|superintendent": {
  "phonetic": "/ˌsjuːpərɪnˈtendənt/"
 },
 "391|inviolable": {
  "phonetic": "/ɪnˈvaɪələbl/"
 },
 "391|tribunal": {
  "phonetic": "/traɪˈbjuːnəl/"
 },
 "392|ideology": {
  "phonetic": "/ˌaɪdiˈɒlədʒi/"
 },
 "392|ideological": {
  "phonetic": "/ˌaɪdiəˈlɒdʒɪkl/"
 },
 "392|residual": {
  "phonetic": "/rɪˈzɪdjuəl/"
 },
 "392|bourgeois": {
  "phonetic": "/ˈbʊəʒwɑː/"
 },
 "392|bourgeoisie": {
  "phonetic": "/ˌbʊəʒwɑːˈziː/"
 },
 "392|proletarian": {
  "phonetic": "/ˌprəʊlɪˈteərɪən/"
 },
 "392|politburo": {
  "phonetic": "/ˈpɒlɪtˌbjʊərəʊ/"
 },
 "392|underclass": {
  "pos": "n. / a.",
  "meaning": "n. 下层社会;低年级 a. 低年级的"
 },
 "392|republican": {
  "pos": "a. / n.",
  "meaning": "a. 共和政体的 n. [R-]共和党人"
 },
 "392|tory": {
  "pos": "n. / a.",
  "meaning": "n. (英国)保守党 a. 保守党的"
 },
 "392|fascist": {
  "phonetic": "/ˈfæʃɪst/",
  "pos": "n. / a.",
  "meaning": "n. 法西斯分子 a. 法西斯主义的"
 },
 "392|fascism": {
  "phonetic": "/ˈfæʃɪzəm/"
 },
 "392|nazi": {
  "pos": "n. / a.",
  "meaning": "n. 纳粹分子 a. 纳粹党的"
 },
 "392|fanatic(al)": {
  "pos": "n. / a.",
  "meaning": "n. 狂热者 a. 狂热的"
 },
 "392|dagger": {
  "pos": "n. / v.",
  "meaning": "n. 匕首 v. 用匕首刺"
 },
 "392|warhead": {
  "phonetic": "/ˈwɔːhed/"
 },
 "392|missile": {
  "phonetic": "/ˈmɪsaɪl/"
 },
 "392|torpedo": {
  "pos": "n. / vt.",
  "meaning": "n. 鱼雷 vt. 用鱼雷轰击"
 },
 "392|grenade": {
  "phonetic": "/ɡrɪˈneɪd/"
 },
 "392|brigade": {
  "phonetic": "/brɪˈɡeɪd/"
 },
 "392|submarine": {
  "phonetic": "/sʌbməˈriːn/",
  "pos": "n. / a.",
  "meaning": "n. 潜水艇 a. 海下的"
 },
 "392|warship": {
  "phonetic": "/ˈwɔːʃɪp/"
 },
 "392|garrison": {
  "pos": "n. / v.",
  "meaning": "n. 卫戍部队 v. 驻防"
 },
 "392|crusade": {
  "phonetic": "/kruːˈseɪd/",
  "pos": "n. / vi.",
  "meaning": "n. 十字军东征;运动,斗争 vi. 参与(运动)"
 },
 "392|morale": {
  "phonetic": "/mɒˈrɑːl/"
 },
 "393|bugle": {
  "phonetic": "/ˈbjuːɡl/"
 },
 "393|armament": {
  "phonetic": "/ˈɑːməmənt/"
 },
 "393|armo(u)r": {
  "phonetic": "/ˈɑːmə/",
  "pos": "n. / v.",
  "meaning": "n. 盔甲 v. 为…穿盔甲"
 },
 "393|crib": {
  "pos": "n. / v.",
  "meaning": "n. 饲料槽 v. 抄袭"
 },
 "393|rascal": {
  "phonetic": "/ˈrɑːskəl/"
 },
 "393|delinquent": {
  "pos": "a. / n.",
  "meaning": "a. 犯法的 n. (尤指少年犯)违法者"
 },
 "393|tattoo": {
  "phonetic": "/təˈtuː/",
  "pos": "n. / vt.",
  "meaning": "n. 文身 vt. 刺花纹于"
 },
 "393|outlaw": {
  "pos": "n. / vt.",
  "meaning": "n. 歹徒 vt. 剥夺…的法律保护"
 },
 "393|err": {
  "phonetic": "/ɜː/"
 },
 "393|misbehavio(u)r": {
  "phonetic": "/ˌmɪsbɪˈheɪvjə/"
 },
 "393|underworld": {
  "phonetic": "/ˈʌndəwɜːld/"
 },
 "393|prostitute": {
  "pos": "n. / vt.",
  "meaning": "n. 妓女 vt. 卖身;滥用(才能等)"
 },
 "394|borderline": {
  "pos": "a. / n.",
  "meaning": "a. 边界的;不确定的 n. 界线,国界"
 },
 "394|rehouse": {
  "phonetic": "/ˌriːˈhaʊz/"
 },
 "394|high-rise": {
  "pos": "a. / n.",
  "meaning": "a. 多层的,高耸的 n. 高层建筑"
 },
 "394|corridor": {
  "phonetic": "/ˈkɒrɪdɔː/"
 },
 "394|foyer": {
  "phonetic": "/ˈfɔɪeɪ/"
 },
 "394|porch": {
  "phonetic": "/ˈpɔːtʃ/"
 },
 "394|booth": {
  "phonetic": "/buːð/"
 },
 "394|signpost": {
  "phonetic": "/ˈsaɪnpəʊst/"
 },
 "395|reservoir": {
  "phonetic": "/ˈrezəvwɑː/"
 },
 "395|stink": {
  "pos": "v. / n.",
  "meaning": "v. 发恶臭 n. 恶臭"
 },
 "395|smudge": {
  "pos": "n. / v.",
  "meaning": "n. 污点,渍痕 v. 涂污,弄脏"
 },
 "395|blot": {
  "pos": "n. / v.",
  "meaning": "n. 墨渍;污点 v. 弄上墨渍;(用吸墨纸等)吸干;玷辱(名誉等)"
 },
 "395|bleach": {
  "pos": "v. / n.",
  "meaning": "v. 漂白 n. 漂白(剂)"
 },
 "395|detergent": {
  "pos": "n. / a.",
  "meaning": "n. 洗涤剂 a. 洗涤的"
 },
 "395|takeaway": {
  "pos": "n. / a.",
  "meaning": "n. 外卖食物 a. 外卖的"
 },
 "395|leftovers": {
  "phonetic": "/ˈleftəʊvəz/"
 },
 "395|gourmet": {
  "phonetic": "/ˈɡʊəmeɪ/"
 },
 "395|enzyme": {
  "phonetic": "/ˈenzaɪm/"
 },
 "395|starch": {
  "pos": "n. / vt.",
  "meaning": "n. 淀粉;粉浆 vt. 浆(衣服等)"
 },
 "395|frosting": {
  "meaning": "(撒在蛋糕上的)糖霜"
 },
 "395|vegetarian": {
  "pos": "n. / a.",
  "meaning": "n. 素食者 a. 素食者的;不含肉类的"
 },
 "395|raspberry": {
  "phonetic": "/ˈrɑːzbəri/"
 },
 "395|cauliflower": {
  "phonetic": "/ˈkɒlɪflaʊə/"
 }
};

/* 整条漏抽，按原页补录；after 为原页上一条，用于插回位序 */
const ADDS = [
 {
  "pageNo": 388,
  "printedPage": 383,
  "word": "fiancé",
  "after": "groom",
  "phonetic": "/fiˈɒnseɪ/",
  "pos": "n.",
  "meaning": "未婚夫",
  "definition": "the man that a woman is engaged to marry 未婚夫",
  "column": "left"
 },
 {
  "pageNo": 388,
  "printedPage": 383,
  "word": "fiancée",
  "after": "fiancé",
  "phonetic": "/fiˈɒnseɪ/",
  "pos": "n.",
  "meaning": "未婚妻",
  "definition": "the woman that a man is engaged to marry 未婚妻",
  "column": "left"
 },
 {
  "pageNo": 388,
  "printedPage": 383,
  "word": "début",
  "after": "in-laws",
  "phonetic": "/ˈdeɪbjuː/",
  "pos": "n.",
  "meaning": "初次登台,初次公开露面",
  "definition": "the first public appearance of a performer 初次登台",
  "column": "left"
 },
 {
  "pageNo": 388,
  "printedPage": 383,
  "word": "acrobat",
  "after": "début",
  "phonetic": "/ˈækrəbæt/",
  "pos": "n.",
  "meaning": "杂技演员",
  "definition": "a person who performs difficult acts in a circus 杂技演员",
  "column": "left"
 },
 {
  "pageNo": 390,
  "printedPage": 385,
  "word": "satin",
  "after": "texture",
  "phonetic": "/ˈsætɪn/",
  "pos": "n. / a.",
  "meaning": "n. 缎 a. 像缎子一样光滑的",
  "definition": "a smooth shiny fabric 缎",
  "column": "right"
 },
 {
  "pageNo": 391,
  "printedPage": 386,
  "word": "attaché",
  "after": "ambassador",
  "phonetic": "/əˈtæʃeɪ/",
  "pos": "n.",
  "meaning": "使馆随员",
  "definition": "a person who works at an embassy 使馆随员",
  "column": "left"
 }
];

async function RUN(payload) {
  const { fix, adds, pages, apply, by } = payload;
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  let es = await TB.entries(B.id, true);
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
  /* 补录漏抽条目 */
  const added = [];
  for (const a of adds) {
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const exists = es.some(e => e.pageNo === a.pageNo && norm(e.word) === norm(a.word));
    if (exists) { added.push({ word: a.word, skipped: 'exists' }); continue; }
    const list = es.filter(e => e.pageNo === a.pageNo).sort((x, y) => x.order - y.order);
    const anchor = list.find(e => norm(e.word) === norm(a.after));
    if (!anchor) { added.push({ word: a.word, skipped: 'no-anchor' }); continue; }
    const idx = list.indexOf(anchor);
    const next = list[idx + 1];
    const order = next ? (anchor.order + next.order) / 2 : anchor.order + 1;
    added.push({ word: a.word, after: a.after, order, anchor: anchor.order, next: next && next.order });
    if (!apply) { es.push({ pageNo: a.pageNo, word: a.word, order, dry: true }); continue; }
    const now = Date.now();
    const e = {
      id: `${B.id}:e:${a.pageNo}:${Math.floor(order)}:${Math.random().toString(36).slice(2, 5)}`,
      bookId: B.id, pageNo: a.pageNo, printedPage: a.printedPage, level: B.level || '专四', order,
      word: a.word, phonetic: a.phonetic, pos: a.pos, meaning: a.meaning, definition: a.definition,
      column: a.column, originalOrder: a.pageNo,
      example: '', exampleTranslation: '', mnemonic: '', derivatives: '', pageType: '', nullFields: [],
      partId: anchor.partId, partTitle: anchor.partTitle, lessonId: anchor.lessonId, lessonTitle: anchor.lessonTitle,
      confidence: 0.95, modelConfidence: 0.95, needsReview: false, confirmed: false,
      provenance: 'page_vision', sourceText: '', ai: false, userEdited: false, createdAt: now, updatedAt: now
    };
    const mw = await TB.mergeEntryToMaster(e, B);
    e.confirmed = true; e.confirmedAt = now; e.confirmedBy = by;
    e.reviewStatus = 'verified'; e.verifiedBy = by; e.verifiedAt = now; e.checkedBy = by; e.checkedAt = now;
    e.reviewAction = 'verified'; e.reviewActionAt = now;
    e.schemaVersion = 2;
    e.review = { mode: 'page_vision', lastAction: 'page_verify', lastActionAt: now, pageVerifiedAt: now, pageVerifiedBy: by, evidence: { pageNo: a.pageNo, image: 'audit/review/p' + String(a.pageNo).padStart(3, '0') + '.jpg' }, reverifyRequired: false };
    const ev = '原图 P' + a.pageNo + ' 逐条对照（整条漏抽，补录）';
    e.contentCompleteness = { word: { state: 'complete', by, at: now, evidence: ev }, phonetic: { state: 'complete', by, at: now, evidence: ev }, pos: { state: 'complete', by, at: now, evidence: ev }, meaning: { state: 'complete', by, at: now, evidence: ev } };
    await DB.put('bookentries', e);
    B.stats = B.stats || {}; B.stats.entries = (B.stats.entries || 0) + 1; B.stats.confirmed = (B.stats.confirmed || 0) + 1;
    await TB.saveBook(B);
    await DB.put('meta', { id: 'addentry:' + now.toString(36), at: now, by, note: 'P' + a.pageNo + ' 整条漏抽，对照原图补录 ' + a.word, entry: e, master: mw && mw.id });
    es.push(e);
  }
  if (apply && added.length) TB.invalidate(B.id);
  let verify = [];
  if (apply) {
    es = await TB.entries(B.id, true);
    for (const pn of pages) {
      const n = es.filter(e => e.pageNo === pn).length;
      if (!n) { verify.push({ pageNo: pn, verified: 0, skipped: 0, empty: true }); continue; }
      verify.push(await p1PageVerify(B, pn, { by }));
    }
    await DB.put('meta', {
      id: 'pagebatch:39:' + Date.now().toString(36), at: Date.now(), by,
      note: 'P386-P395 逐页对照原图：先修正字段 + 补录漏抽，再整页升级 verified', pages, fixCount: fixes.length, addCount: added.length, verify
    });
  }
  return { apply: !!apply, pages, fixes, added, verify, by };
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
    const out = await ev(`(${RUN.toString()})(${JSON.stringify({ fix: FIX, adds: ADDS, pages: PAGES, apply, by: 'assisted_vision' })})`, 600000);
    fs.writeFileSync(`${DIR}/p1-page-batch39-${apply ? 'apply' : 'dry'}-2026-12-12.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, fixes: out.fixes.length, added: out.added, verify: out.verify }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
