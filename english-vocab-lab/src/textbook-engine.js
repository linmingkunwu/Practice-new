/* ============================================================
   教材引擎：PDF 页面、版式解析、TOC、分批 OCR、词条入库
   ============================================================ */

const TB_PDF_SOURCES = [
  ['https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/', 'pdf.min.js', 'pdf.worker.min.js'],
  ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/', 'pdf.min.js', 'pdf.worker.min.js'],
  ['https://unpkg.com/pdfjs-dist@3.11.174/build/', 'pdf.min.js', 'pdf.worker.min.js']
];

async function tbEnsurePdfJs() {
  if (window.pdfjsLib) {
    if (!ensurePdfWorker() && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = TB_PDF_SOURCES[0][0] + 'pdf.worker.min.js';
    }
    return window.pdfjsLib;
  }
  let last = null;
  for (const [base, lib, worker] of TB_PDF_SOURCES) {
    try {
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        const timer = setTimeout(() => rej(new Error('加载超时')), 8000);
        s.src = base + lib;
        s.onload = () => { clearTimeout(timer); res(); };
        s.onerror = () => { clearTimeout(timer); rej(new Error('脚本加载失败')); };
        document.head.appendChild(s);
      });
      if (window.pdfjsLib) {
        if (!ensurePdfWorker()) window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + worker;
        return window.pdfjsLib;
      }
    } catch (e) { last = e; }
  }
  throw new Error('PDF 解析库加载失败（已尝试 3 个 CDN）。请联网后重试。' + (last ? ' ' + last.message : ''));
}

async function tbOpenPdf(file) {
  const pdfjsLib = await tbEnsurePdfJs();
  const buf = await file.arrayBuffer();
  const doc = pdfjsLib.getDocument({ data: buf }).promise;
  return Promise.race([
    doc,
    new Promise((_, rej) => setTimeout(() => rej(new Error('PDF 读取超时（30 秒）。请重试；文件较大时请先拆分。')), 30000))
  ]);
}

const TB_TEXT = {
  clean(s) { return String(s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); },
  isChinese(s) { return /[\u4e00-\u9fa5]/.test(String(s || '')); },
  isPageNumber(s) {
    return /^[\s·•\-–—]*(?:第\s*)?\d{1,4}\s*(?:页)?[\s·•\-–—]*$/.test(String(s || '').trim());
  },
  isHeading(s) {
    return /^(?:Part|PART|Lesson|LESSON|Unit|UNIT|Chapter|CHAPTER)\s+[IVXLC\d]+[\s.:：]?/i.test(s) ||
      /^第\s*[一二三四五六七八九十百\d]+\s*(?:部分|课|章|单元)/.test(s);
  },
  headingInfo(s) {
    let m = String(s).match(/^(Part|PART)\s*([IVXLC]+|\d+)\b[\s.:：-]*(.*)$/);
    if (m) return { type: 'part', number: m[2], title: TB_TEXT.clean(m[3]) || `Part ${m[2]}` };
    m = String(s).match(/^(Lesson|LESSON|Unit|UNIT|Chapter|CHAPTER)\s*(\d+)\b[\s.:：-]*(.*)$/);
    if (m) return { type: 'lesson', number: m[2], title: `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${m[3] ? ' ' + TB_TEXT.clean(m[3]) : ''}` };
    m = String(s).match(/^第\s*([一二三四五六七八九十百\d]+)\s*(部分|课|章|单元)[\s.:：-]*(.*)$/);
    if (m) return { type: m[2] === '部分' ? 'part' : 'lesson', number: m[1], title: TB_TEXT.clean(s) };
    return null;
  },
  stripNumber(s) { return String(s || '').replace(/^\s*\d{1,4}\s*[.、)．]\s*/, ''); },
  hasIpa(s) { return /\/[^/\n]{1,60}\/|\[[^\]\n]{1,60}\]/.test(s); },
  ipa(s) { const m = String(s).match(/(\/[^/\n]{1,60}\/|\[[^\]\n]{1,60}\])/); return m ? m[1] : ''; },
  pos(s) { const m = String(s).match(/\b((?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|aux|phr)\s*\.)/i); return m ? m[1].replace(/\s+/g, '') : ''; },
  isTocLine(s) { return /(?:\.{3,}|…{2,}|\s{2,})\s*\d{1,4}\s*$/.test(String(s)) && TB_TEXT.isChinese(s); },
  isTocPage(text) {
    const lines = String(text || '').split(/\n/).filter(Boolean);
    if (lines.length < 3) return false;
    if (/Contents|目录|Table of Contents/i.test(text) && lines.filter(l => /^(Lesson|Part|Unit|Chapter|第.+课)/i.test(TB_TEXT.clean(l))).length >= 2) return true;
    const toc = lines.filter(l => TB_TEXT.isTocLine(l) || /^(Lesson|Part|Unit)\s+[IVXLC\d]+/i.test(TB_TEXT.clean(l))).length;
    return toc / lines.length > 0.35;
  },
  isFurniture(s, page, book) {
    const t = TB_TEXT.clean(s);
    if (!t) return true;
    if (TB_TEXT.isPageNumber(t)) return true;
    if (t.length <= 2 && !TB_TEXT.isChinese(t) && !/[A-Za-z]/.test(t)) return true;
    if (book && book.title && t.includes(book.title) && t.length < book.title.length + 10) return true;
    if (/^(华研外语|外语教学与研究出版社|出版社|Vocabulary|Word List|词汇表)$/i.test(t)) return true;
    if (/\d{1,4}\s*$/.test(t) && (t.includes('专四') || t.includes('专八') || t.includes('词汇')) && t.length < 30) return true;
    return false;
  }
};

/* 英文高频词：用于识别「看起来像英文、实际是随机字母」的伪文字层。 */
const TB_COMMON_WORDS = new Set(('the and of to in a is that for it as with be this are or from by at an not on was were has have will can if but they you we he she his her their our which when what all one more about into than then so no do does did would could should may might must also such other these those there here only very much many some any each both few most its your my me him them us who whom whose where why how').split(' '));

/* 常用汉字：用于识别「看起来像中文、实际是随机汉字」的伪文字层（生僻字表）。 */
const TB_COMMON_CJK = new Set('的一是在不了有和人这中大为上个国我以要他时来用们生到作地于出就分对成会可主发年动同工也能下过子说产种面而方后多定行学法所民得经十三之进着等部度家电力里如水化高自二理起小物现实加量都两体制机当使点从业本去把性好应开它合还因由其些然前外天政四日那社义事平形相全表间样与关各重新线内数正心反你明看原又么利比或但质气第向道命此变条只没结解问意建月公无系军很情者最立代想已通并提直题党程展五果料象员革位入常文总次品式活设及管特件长求老头基资边流路级少图山统接知较将组见计别她手角期根论运农指几九区强放决西被干做必战先回则任取据处队南给色光门即保治北造百规热领七海口东导器压志世金增争济阶油思术极交受联什认六共权收证改清己美再采转更单风切打白教速花带安场身车例真务具万每目至达走积示议声报斗完类八离华名确才科张信马节话米整空元况今集温传土许步群广石记需段研界拉林律叫且究观越织装影算低持音众书布复容儿须际商非验连断深难近矿千周委素技备半办青省列习响约支般史感劳便团往酸历市克何除消构府称太准精值号率族维划选标写存候毛亲快效斯院查江型眼王按格养易置派层片始却专状育厂京识适属圆包火住调满县局照参红细引听该铁价严龙飞词义例句短语释义音标词性'.split(''));

/* 判断 PDF 文字层是否可信。   扫描书常带 OCR 伪文字层：字体为 Identity-H 且缺少 ToUnicode 映射时，   PDF.js 读出的全是乱码。仅按字符数判断会把乱码当正文，提取出垃圾词条。 */
function tbTextQuality(text) {
  const s = String(text || '').replace(/\s+/g, '');
  const chars = s.length;
  const base = { chars, ok: false, reason: '', latinRatio: 0, cjkRatio: 0, weirdRatio: 0, words: 0 };
  if (chars < 40) return { ...base, reason: 'too-short' };
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  const cjk = (s.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) || []).length;
  const hanList = s.match(/[\u4e00-\u9fff]/g) || [];
  const hanCommon = hanList.filter(c => TB_COMMON_CJK.has(c)).length;
  const weirdRe = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u00ad\u0378\u0379\u0380-\u0383\u0f00-\u0fff\u1000-\u109f\u1780-\u17ff\u200b-\u200f\u202a-\u202e\u2060-\u206f\u2190-\u21ff\u2200-\u22ff\u2300-\u23ff\u2460-\u24ff\u25a0-\u27bf\u2e00-\u2e7f\ue000-\uf8ff\ufff0-\uffff\ufffd]/g;
  const weird = (s.match(weirdRe) || []).length + (s.match(/[〆〜«»]/g) || []).length;
  // 只统计字符种类足够的英文词；乱码常出现 oooooooo、xxxxxx 这类重复字母串
  const tokens = (s.match(/[A-Za-z][A-Za-z'’-]{1,23}/g) || [])
    .filter(t => new Set(t.toLowerCase().replace(/[^a-z]/g, '')).size >= 3);
  const words = tokens.length;
  const latinRatio = latin / chars, cjkRatio = cjk / chars, weirdRatio = weird / chars;
  const lines = String(text || '').split(/\n/).filter(l => l.trim());
  /* Identity-H 缺 ToUnicode 时，抽取文本常表现为每行以反斜杠开头（实测整本扫描书如此）。
     正常英文/中文正文不会出现这种行首比例。 */
  const slashLead = lines.length ? lines.filter(l => /^\s*\\/.test(l)).length / lines.length : 0;
  /* 拆字伪中文：正常中文句子不会每个字之间都插空格；
     实测伪文字层抽出来的是「中 团 《 ® 有 码 方 载」这种逐字空格。 */
  const spaced = lines.filter(l => {
    const parts = l.trim().split(/\s+/).filter(Boolean);
    if (parts.length < 8) return false;
    const singles = parts.filter(p => p.length === 1).length;
    return singles / parts.length > 0.8 && /[\u4e00-\u9fff]/.test(l);
  }).length;
  const spacedRatio = lines.length ? spaced / lines.length : 0;
  const cjkCommonRatio = hanList.length ? +(hanCommon / hanList.length).toFixed(3) : 0;
  const q = { ...base, latinRatio, cjkRatio, weirdRatio, words, slashLead: +slashLead.toFixed(3), spacedRatio: +spacedRatio.toFixed(3), cjkCommonRatio };
  if (weirdRatio > 0.012) return { ...q, reason: 'garbled-symbols' };
  if (words >= 8 && slashLead > 0.3) return { ...q, reason: 'garbled-latin' };
  if (spacedRatio > 0.3) return { ...q, reason: 'garbled-spaced-cjk' };
  /* 伪中文层：字数够、但几乎不含常用字（实测整本扫描书抽出的都是「祸玢穴卵忌蹁」这类）。 */
  if (hanList.length >= 40 && hanList.length / chars >= 0.35 && cjkCommonRatio < 0.06) return { ...q, reason: 'garbled-cjk' };
  if (words < 5 && cjkRatio < 0.35) return { ...q, reason: 'no-words' };
  if (latinRatio < 0.15 && cjkRatio < 0.5) return { ...q, reason: 'low-latin' };
  /* 缺少 ToUnicode 的 Identity-H 字体不仅产生符号乱码，还会产生「看起来像英文」的随机字母
     （实测整本扫描书出现 hgrAPc / D'u►u*Jj 这类）。它们拉丁比例很高、符号比例很低，
     只靠上面的规则会把乱码判成可信正文，导致这些页被 OCR 跳过。 */
  if (words >= 20 && cjkRatio < 0.05) {
    const common = tokens.filter(t => TB_COMMON_WORDS.has(t.toLowerCase())).length;
    if (common / words < 0.03) return { ...q, reason: 'garbled-latin' };
  }
  return { ...q, ok: true, reason: 'ok' };
}

function tbTextLayoutFromItems(items, pageWidth, pageHeight) {
  const list = items.map(it => {
    const str = String(it.str || '').replace(/\s+/g, ' ').trim();
    if (!str) return null;
    const tr = it.transform || [1, 0, 0, 1, 0, 0];
    return { str, x: tr[4], y: tr[5], w: it.width || str.length * 5, h: it.height || 10, font: it.fontName || '' };
  }).filter(Boolean);
  list.sort((a, b) => (b.y - a.y) || (a.x - b.x));
  const lines = [];
  for (const it of list) {
    // 只合并同一栏内的文字碎片；栏间距通常明显大于字高，不能用页宽百分比判断
    const gap = Math.max(6, (it.h || 10) * 1.6);
    let line = lines.find(l => Math.abs(l.y - it.y) <= 3.5 &&
      it.x - l.x2 < gap && l.x - (it.x + it.w) < gap);
    if (!line) { line = { y: it.y, x: it.x, x2: it.x + it.w, h: it.h, parts: [] }; lines.push(line); }
    line.parts.push(it);
    line.x = Math.min(line.x, it.x);
    line.x2 = Math.max(line.x2, it.x + it.w);
    line.h = Math.max(line.h, it.h);
  }
  lines.forEach(l => {
    l.parts.sort((a, b) => a.x - b.x);
    let text = '';
    l.parts.forEach((p, i) => {
      if (i && p.x - (l.parts[i - 1].x + l.parts[i - 1].w) > Math.max(2, p.h * 0.18)) text += ' ';
      text += p.str;
    });
    l.text = TB_TEXT.clean(text);
    l.width = l.x2 - l.x;
    l.cx = (l.x + l.x2) / 2;
  });
  lines.sort((a, b) => (b.y - a.y) || (a.x - b.x));
  return { lines, width: pageWidth, height: pageHeight };
}

function tbReadingOrder(lines, pageWidth) {
  const left = lines.filter(l => l.cx < pageWidth * 0.52);
  const right = lines.filter(l => l.cx >= pageWidth * 0.52);
  const isDouble = right.length >= 4 && left.length >= 4 && right.length / lines.length > 0.2;
  if (!isDouble) return lines.slice().sort((a, b) => (b.y - a.y) || (a.x - b.x));
  const sort = arr => arr.slice().sort((a, b) => (b.y - a.y) || (a.x - b.x));
  return sort(left).concat(sort(right));
}

function tbParseInlineEntry(line) {
  let s = TB_TEXT.stripNumber(TB_TEXT.clean(line));
  if (!s || /^(Lesson|Part|Unit|Chapter)\b/i.test(s)) return null;
  const ipa = TB_TEXT.ipa(s);
  const pos = TB_TEXT.pos(s);
  const hasZh = TB_TEXT.isChinese(s);
  if (!hasZh && !ipa) return null;
  // 先取单词：直到 IPA、词性标记或中文出现
  const cut = s.search(/\/[^/\n]{1,60}\/|\[[^\]\n]{1,60}\]|[\u4e00-\u9fa5]/);
  let head = cut >= 0 ? s.slice(0, cut) : s;
  head = head.replace(/[（(].*?[)）]/g, ' ').trim();
  head = head.replace(/\s+/g, ' ');
  const wm = head.match(/^([A-Za-z][A-Za-z'’.-]*(?:\s+[A-Za-z][A-Za-z'’.-]*){0,4})$/);
  if (!wm) return null;
  const word = wm[1].trim();
  if (word.length < 2 || word.length > 55) return null;
  let rest = s.slice(s.indexOf(word) + word.length).trim();
  const phonetic = ipa || TB_TEXT.ipa(rest);
  const partOfSpeech = pos || TB_TEXT.pos(rest);
  let meaning = rest
    .replace(/\/[^/\n]{1,60}\/|\[[^\]\n]{1,60}\]/g, ' ')
    .replace(/\b(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|aux|phr)\s*\./ig, ' ')
    .replace(/^[\s,;:：，；、.．\-–—\/|]+/, '')
    .trim();
  meaning = TB_TEXT.clean(meaning).replace(/^[\s\/,;:：，；、.．\-–—|]+/, '');
  if (!meaning) return null;
  let definition = '';
  const dm = meaning.match(/^([\u4e00-\u9fa5][\u4e00-\u9fa5；;，,、（）()\s]*(?:等|的)?)\s+((?:to|a|an|the|sb|sth)\s+.{6,})$/i);
  if (dm) { definition = dm[2].trim(); meaning = dm[1].trim(); }
  const confidence = (phonetic ? 0.97 : 0.86) - (TB_TEXT.isChinese(meaning) ? 0 : 0.08);
  return {
    word, phonetic, pos: partOfSpeech, meaning, definition,
    bbox: { x: line.x, y: line.y, w: line.width, h: line.h || 20 },
    confidence: clamp(confidence, 0.5, 0.99),
    needsReview: confidence < 0.8
  };
}

function tbIsWordOnly(line) {
  let s = TB_TEXT.clean(line);
  if (!s || TB_TEXT.isChinese(s) || TB_TEXT.hasIpa(s)) return false;
  s = TB_TEXT.stripNumber(s);
  if (s.length < 2 || s.length > 48) return false;
  if (!/^[A-Za-z][A-Za-z'’ .-]*$/.test(s)) return false;
  const words = s.split(/\s+/);
  if (words.length > 5) return false;
  if (TB_TEXT.isHeading(s)) return false;
  if (/^(the|a|an|and|or|of|to|in|on|for|with|by|as|is|are|was|were|be|been|being)$/i.test(s)) return false;
  return true;
}

function tbParseEntriesFromLines(rawLines, page, book) {
  const lines = tbReadingOrder(rawLines, page.width || 1000);
  const entries = [];
  let current = null;
  let currentLesson = '';
  const pageH = page.height || 1200;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const text = TB_TEXT.clean(line.text);
    if (!text) continue;
    if (line.y < 38 || line.y > pageH - 32) continue;
    if (TB_TEXT.isFurniture(text, page, book)) continue;
    const hi = TB_TEXT.headingInfo(text);
    if (hi) { if (hi.type === 'lesson') currentLesson = hi.title; current = null; continue; }
    if (TB_TEXT.isTocLine(text) && !TB_TEXT.hasIpa(text) && !TB_TEXT.isChinese(text.replace(/\d+\s*$/, ''))) continue;
    let parsed = tbParseInlineEntry(text);
    if (parsed) {
      parsed.order = entries.length + 1;
      parsed.lessonTitle = currentLesson;
      parsed.sourceText = text;
      entries.push(parsed);
      current = entries[entries.length - 1];
      continue;
    }
    if (tbIsWordOnly(text)) {
      const word = TB_TEXT.stripNumber(text);
      const tail = [];
      let j = i + 1;
      for (; j < Math.min(lines.length, i + 4); j++) {
        const nt = TB_TEXT.clean(lines[j].text);
        if (!nt) continue;
        if (tbIsWordOnly(nt) || tbParseInlineEntry(nt) || TB_TEXT.isHeading(nt)) break;
        tail.push(nt);
        if (TB_TEXT.isChinese(nt) && tail.length >= 1) break;
      }
      const tailText = tail.join(' ');
      const phonetic = TB_TEXT.ipa(tailText);
      const partOfSpeech = TB_TEXT.pos(tailText);
      let meaning = tailText
        .replace(/\/[^/\n]{1,60}\/|\[[^\]\n]{1,60}\]/g, ' ')
        .replace(/\b(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|aux|phr)\s*\./ig, ' ')
        .replace(/^[\s,;:：，；、.．\-–—\/|]+/, '').trim();
      if (meaning || phonetic) {
        entries.push({
          word, phonetic, pos: partOfSpeech, meaning: TB_TEXT.clean(meaning),
          bbox: { x: line.x, y: line.y, w: line.width, h: line.h || 20 },
          order: entries.length + 1, lessonTitle: currentLesson, sourceText: [text, ...tail].join(' '),
          confidence: meaning ? (phonetic ? 0.9 : 0.78) : 0.55,
          needsReview: !meaning || !phonetic
        });
        current = entries[entries.length - 1];
        i = j - 1;
        continue;
      }
    }
    if (current && TB_TEXT.isChinese(text) && !TB_TEXT.hasIpa(text) && entries.length) {
      current.meaning = TB_TEXT.clean((current.meaning + (TB_TEXT.isChinese(current.meaning) ? '' : ' ') + text).slice(0, 300));
      current.needsReview = false;
    }
  }
  return entries;
}

function tbDetectPrintedPage(rawLines, pageNo, pageHeight = 0) {
  const isPageNum = (l) => {
    const t = TB_TEXT.clean(l.text);
    return /^[\s·•\-–—]*(?:第\s*)?\d{1,4}\s*(?:页)?[\s·•\-–—]*$/.test(t) || /第\s*\d{1,4}\s*页/.test(t);
  };
  const toNum = (l) => { const m = TB_TEXT.clean(l.text).match(/(\d{1,4})/); return m ? +m[1] : null; };
  // PDF.js 坐标原点在左下：y 小是页脚，y 大是页眉。优先页脚，避免把正文编号当年份/页码。
  const footer = rawLines.filter(l => isPageNum(l) && (!pageHeight || l.y <= pageHeight * 0.14)).sort((a, b) => a.y - b.y)[0];
  const header = rawLines.filter(l => isPageNum(l) && (!pageHeight || l.y >= pageHeight * 0.86)).sort((a, b) => b.y - a.y)[0];
  let n = (footer && toNum(footer)) || (header && toNum(header));
  if (n >= 1900 && n <= 2100) n = null;
  return n && n > 0 && n < 5000 ? n : null;
}

async function tbReadPage(pdf, pageNo, { maxWidth = 1500 } = {}) {
  const page = await pdf.getPage(pageNo);
  const base = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent().catch(() => ({ items: [] }));
  const layout = tbTextLayoutFromItems(textContent.items || [], base.width, base.height);
  const text = layout.lines.map(l => l.text).join('\n');
  const chars = text.replace(/\s/g, '').length;
  // 有字符不等于有可信文字：缺少 ToUnicode 的伪文字层会让整本扫描书被误判成"文字型"
  const quality = tbTextQuality(text);
  const hasText = (chars >= 45 || (textContent.items || []).length >= 18) && quality.ok;
  const scale = Math.min(2.2, Math.max(1, maxWidth / base.width));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  const tw = 260; const th = Math.round(canvas.height * (tw / canvas.width));
  const thumbCanvas = document.createElement('canvas'); thumbCanvas.width = tw; thumbCanvas.height = th;
  thumbCanvas.getContext('2d').drawImage(canvas, 0, 0, tw, th);
  const thumb = thumbCanvas.toDataURL('image/jpeg', 0.7);
  canvas.width = 0; canvas.height = 0; thumbCanvas.width = 0; thumbCanvas.height = 0;
  const lines = layout.lines.map(l => ({ text: l.text, x: l.x, y: l.y, cx: l.cx, width: l.width }));
  return { layout, text, lines, chars, hasText, textQuality: quality, dataUrl, thumb, width: base.width, height: base.height, printedPage: tbDetectPrintedPage(layout.lines, pageNo, base.height) };
}

function tbExtractCoverMeta(book, pages) {
  const text = pages.slice(0, 2).map(p => p.text || '').join('\n');
  if (!text) return;
  const isbn = text.match(/ISBN[^\d]{0,6}([\d-]{10,20})/i);
  const pub = text.match(/出版社[：:\s]*([^\n]{2,30})/);
  const ed = text.match(/(\d{4})\s*年(?:\s*\d+\s*月)?\s*(?:第\s*[一二三四五六七八九十\d]+\s*版)?/);
  let changed = false;
  if (!book.isbn && isbn) { book.isbn = isbn[1].trim(); changed = true; }
  if (!book.publisher && pub) { book.publisher = pub[1].trim(); changed = true; }
  if (!book.edition && ed) { book.edition = ed[0].replace(/\s+/g, ' ').trim(); changed = true; }
  return changed;
}

async function tbImportPdf(book, file, opts = {}) {
  const pdf = await tbOpenPdf(file);
  const total = pdf.numPages;
  const from = clamp(+opts.from || 1, 1, total);
  const to = clamp(+opts.to || total, from, total);
  const existing = await TB.pages(book.id, true);
  let pageNo = existing.length ? Math.max(...existing.map(p => p.pageNo)) : 0;
  const startNo = pageNo + 1;
  /* 分块导入同一文件时必须复用同一条文件记录：
     否则每块都会把整本 PDF（本例 216MB）再存一遍，存储成倍膨胀。 */
  let fileRec = opts.fileRecord || null;
  if (!fileRec) {
    fileRec = await TB.saveFile(book.id, file);
    book.files = Array.isArray(book.files) ? book.files : [];
    book.files.push({ id: fileRec.id, name: file.name, size: file.size, addedAt: fileRec.addedAt, from: startNo });
  }
  const imported = [];
  let entryCount = 0;
  const newEntries = [];
  const onProgress = opts.onProgress || (() => { });
  for (let n = from; n <= to; n++) {
    onProgress({ current: n - from + 1, total: to - from + 1, pageNo: pageNo + 1, phase: 'render' });
    const p = await tbReadPage(pdf, n);
    pageNo++;
    const pageId = `${book.id}:p${pageNo}`;
    await TB.pageImage(pageId, p.dataUrl);
    const rec = {
      id: pageId, bookId: book.id, pageNo, sourcePageNo: n, sourceFileId: fileRec.id, fileName: file.name,
      printedPage: p.printedPage, width: p.width, height: p.height, thumb: p.thumb,
      text: p.text, lines: p.lines || [], chars: p.chars, hasText: p.hasText, isToc: TB_TEXT.isTocPage(p.text),
      ocrStatus: p.hasText ? 'text' : 'pending', ocrMethod: p.hasText ? 'text' : '', entriesCount: 0,
      confidence: p.hasText ? 0.98 : 0,
      textQuality: p.textQuality ? {
        ok: p.textQuality.ok, reason: p.textQuality.reason, words: p.textQuality.words,
        weirdRatio: +p.textQuality.weirdRatio.toFixed(3), latinRatio: +p.textQuality.latinRatio.toFixed(3),
        slashLead: +(p.textQuality.slashLead || 0)
      } : null,
      error: '', createdAt: Date.now(), updatedAt: Date.now()
    };
    if (p.hasText && !rec.isToc) {
      const parsed = tbParseEntriesFromLines(p.layout.lines, { width: p.width, height: p.height }, book);
      rec.entriesCount = parsed.length;
      parsed.forEach((e, idx) => {
        newEntries.push(tbMakeEntry(book, rec, e, idx, 'text', 0.97));
      });
      entryCount += parsed.length;
    }
    await TB.savePage(rec);
    imported.push(rec);
    if (newEntries.length) await TB.saveEntries(newEntries.splice(0));
    await new Promise(r => setTimeout(r, 0));
  }
  // 整本一致性：扫描书通常全书共用同一套缺少 ToUnicode 的字体。
  // 若绝大多数文字页都不可信，少数被判"可信"的页也要回滚，避免混入乱码词条。
  /* 分块导入时只看本块会漏判：某一块里「可信页」可能刚好占多数。
     质量判定必须按整本书统计，并把此前各块的误判页一并回滚。 */
  const allForQuality = await TB.pages(book.id, true);
  const textish = allForQuality.filter(p => (p.chars || 0) >= 40);
  const garbledCount = textish.filter(p => p.textQuality && p.textQuality.ok === false).length;
  const pseudoLayer = textish.length >= 3 && garbledCount / textish.length >= 0.8;
  if (pseudoLayer) {
    const badPages = allForQuality.filter(p => p.hasText);
    if (badPages.length) {
      for (const p of badPages) {
        p.hasText = false; p.ocrStatus = 'pending'; p.confidence = 0; p.ocrMethod = ''; p.entriesCount = 0;
        await TB.savePage(p);
      }
      const drop = (await TB.entries(book.id, true)).filter(e => badPages.some(p => p.pageNo === e.pageNo) && e.provenance === 'text');
      if (drop.length) { await TB.deleteEntries(drop.map(e => e.id)); entryCount = Math.max(0, entryCount - drop.length); }
    }
    book.textLayerStatus = 'pseudo';
  } else {
    book.textLayerStatus = garbledCount ? 'partial' : 'text';
  }
  book.pageCount = Math.max(pageNo, book.pageCount || 0);
  tbExtractCoverMeta(book, imported);
  if (!book.cover && imported[0]?.thumb) book.cover = imported[0].thumb;
  book.status = imported.length ? 'imported' : book.status;
  await TB.saveBook(book);
  // TOC parse from text pages
  const pages = await TB.pages(book.id, true);
  const tocResult = tbParseToc(book, pages);
  if (tocResult.toc.length && !(book.toc || []).length) {
    book.toc = tocResult.toc;
    await TB.saveBook(book);
    await TB.assignEntriesToLessons(book);
  }
  // 课程边界来源：目录页 / 正文标题 / 未判定。未判定时明确进入"待分配课程"，不虚构课程名。
  const hasLessons = (book.toc || []).some(t => t.type === 'lesson');
  book.lessonStatus = hasLessons
    ? (book.lessonStatus && book.lessonStatus !== 'unassigned' ? book.lessonStatus : (tocResult.source === 'toc' ? 'toc' : 'headings'))
    : 'unassigned';
  await TB.saveBook(book);
  await tbRenumberEntries(book);
  await TB.recount(book);
  const garbled = imported.filter(p => !p.hasText && p.chars >= 40).length;
  return {
    total, from, to, pages: imported.length, entries: entryCount, toc: tocResult.toc.length,
    needsOcr: imported.filter(p => !p.hasText).length, garbled,
    textLayerStatus: book.textLayerStatus, lessonStatus: book.lessonStatus, tocSource: tocResult.source
  };
}

function tbMakeEntry(book, page, parsed, idx, provenance, defaultConfidence) {
  const conf = parsed.confidence != null ? parsed.confidence : defaultConfidence;
  return {
    id: `${book.id}:e:${page.pageNo}:${idx}:${Math.random().toString(36).slice(2, 5)}`,
    bookId: book.id, pageNo: page.pageNo, printedPage: page.printedPage || parsed.printedPage || null,
    level: parsed.level || book.level || '',
    order: (page.pageNo * 10000) + (parsed.order || idx + 1),
    word: String(parsed.word || '').trim(), phonetic: parsed.phonetic || '', pos: parsed.pos || '',
    meaning: parsed.meaning || '', definition: parsed.definition || '',
    // 结构化识别新增字段：保留原书栏位、顺序、例句、助记、派生词与不确定字段清单
    column: parsed.column || '', originalOrder: parsed.originalOrder != null ? parsed.originalOrder : (parsed.order || idx + 1),
    example: parsed.example || '', mnemonic: parsed.mnemonic || '', derivatives: parsed.derivatives || '',
    // 例句译文单独成列；页内跨栏续接标志必须随词条入库，否则入库后无法区分「右栏续文已并回」
    exampleTranslation: parsed.exampleTranslation || '',
    crossColumnContinued: !!parsed.crossColumnContinued,
    crossColumnFragment: parsed.crossColumnFragment || null,
    pageType: parsed.pageType || '', nullFields: Array.isArray(parsed.nullFields) ? parsed.nullFields.slice() : [],
    modelConfidence: parsed.modelConfidence != null ? parsed.modelConfidence : clamp(conf, 0, 1),
    lessonFromModel: parsed.lessonFromModel || '', partFromModel: parsed.partFromModel || '',
    continuesToNextPage: !!parsed.continuesToNextPage, continuesFromPrevious: !!parsed.continuesFromPrevious,
    continuesToNextColumn: !!parsed.continuesToNextColumn, continuesFromPreviousColumn: !!parsed.continuesFromPreviousColumn,
    partId: '', partTitle: '', lessonId: '', lessonTitle: parsed.lessonTitle || '',
    bbox: parsed.bbox || null, confidence: clamp(conf, 0, 1),
    needsReview: parsed.needsReview != null ? !!parsed.needsReview : conf < 0.8,
    confirmed: false, provenance, sourceText: parsed.sourceText || '',
    masterWordId: '', ai: null, userEdited: false, createdAt: Date.now(), updatedAt: Date.now()
  };
}

/* ---------------- TOC ---------------- */
function tbParseToc(book, pages) {
  const textPages = pages.filter(p => p.hasText && p.text);
  const tocPages = textPages.filter(p => p.isToc || /Contents|目录|Table of Contents/i.test(p.text));
  const scanPages = tocPages.length ? tocPages : textPages;
  const printedMap = new Map();
  pages.forEach(p => { if (p.printedPage) printedMap.set(+p.printedPage, p.pageNo); });
  const offsets = pages.filter(p => p.printedPage).map(p => p.pageNo - p.printedPage);
  const medianOffset = offsets.length ? offsets.sort((a, b) => a - b)[Math.floor(offsets.length / 2)] : null;
  const mapPage = (printed) => {
    if (!printed) return null;
    if (printedMap.has(+printed)) return printedMap.get(+printed);
    if (medianOffset != null) return +printed + medianOffset;
    return null;
  };
  const toc = [];
  let partId = '';
  let order = 0;
  const seen = new Set();
  const decodeNumber = (s) => {
    if (/^\d+$/.test(s)) return +s;
    const map = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
    if (map[s]) return map[s];
    if (s.includes('十')) { const [a, b] = s.split('十'); return (map[a] || 1) * 10 + (map[b] || 0); }
    return 0;
  };
  scanPages.forEach(p => {
    const raw = Array.isArray(p.lines) && p.lines.length
      ? p.lines.map(l => ({ text: TB_TEXT.clean(l.text), x: l.x, y: l.y }))
      : String(p.text).split(/\n/).map((l, i) => ({ text: TB_TEXT.clean(l), x: 0, y: -i }));
    raw.forEach(row => {
      const line = row.text;
      if (!TB_TEXT.isHeading(line) && !TB_TEXT.isTocLine(line)) return;
      let hi = TB_TEXT.headingInfo(line);
      if (!hi) return;
      let pm = line.match(/(?:\.{2,}|…{2,}|\s{2,})\s*(\d{1,4})\s*$/);
      if (!pm && !/^(?:Part|Lesson|Unit|Chapter)\s+[IVXLC\d]+$/i.test(line)) {
        pm = line.match(/\s+(\d{1,4})\s*$/);
      }
      let printed = pm ? +pm[1] : null;
      let title = pm ? line.slice(0, pm.index).trim() : line.trim();
      if (printed == null) {
        const numRow = raw.find(r => r !== row && /^\d{1,4}$/.test(r.text) && Math.abs((r.y || 0) - (row.y || 0)) <= 6);
        if (numRow) printed = +numRow.text;
      }
      if (!title) title = hi.title;
      const key = `${hi.type}:${TB.normalize(title)}`;
      if (seen.has(key)) return;
      seen.add(key);
      const mapped = printed != null ? mapPage(printed) : null;
      const startPage = mapped != null ? mapped : (tocPages.length ? null : p.pageNo);
      if (hi.type === 'part') {
        const id = `toc-${book.id}-p-${toc.length + 1}`;
        partId = id;
        toc.push({ id, type: 'part', title: title || hi.title, number: hi.number, startPage, endPage: null, order: ++order });
      } else {
        const id = `toc-${book.id}-l-${toc.length + 1}`;
        toc.push({ id, type: 'lesson', title: title || hi.title, number: hi.number, startPage, endPage: null, partId, order: ++order });
      }
    });
  });
  // 若目录页没有解析到，使用正文中的 Lesson 标题
  if (!toc.filter(t => t.type === 'lesson').length) {
    pages.filter(p => p.hasText && p.text).forEach(p => {
      String(p.text).split(/\n/).forEach(line => {
        const hi = TB_TEXT.headingInfo(TB_TEXT.clean(line));
        if (hi && hi.type === 'lesson' && !seen.has(`lesson:${hi.title}:`)) {
          seen.add(`lesson:${hi.title}:`);
          toc.push({ id: `toc-${book.id}-l-${toc.length + 1}`, type: 'lesson', title: hi.title, number: hi.number, startPage: p.pageNo, endPage: null, partId, order: ++order });
        }
        if (hi && hi.type === 'part') {
          partId = `toc-${book.id}-p-${toc.length + 1}`;
          toc.push({ id: partId, type: 'part', title: hi.title, number: hi.number, startPage: p.pageNo, endPage: null, order: ++order });
        }
      });
    });
  }
  const lessons = toc.filter(t => t.type === 'lesson' && t.startPage).sort((a, b) => a.startPage - b.startPage);
  lessons.forEach((l, i) => { if (lessons[i + 1]) l.endPage = lessons[i + 1].startPage - 1; });
  toc.forEach(t => { if (t.type === 'part' && !t.endPage) { const ls = toc.filter(x => x.type === 'lesson' && x.partId === t.id && x.startPage); if (ls.length) t.endPage = Math.max(...ls.map(x => x.endPage || x.startPage)); } });
  const lessonCount = toc.filter(t => t.type === 'lesson').length;
  return { toc, offsets: medianOffset, source: lessonCount ? (tocPages.length ? 'toc' : 'headings') : 'none' };
}

function tbDefaultToc(book, pages) {
  if ((book.toc || []).length) return book.toc;
  const lessons = pages.filter(p => p.hasText && p.text).map(p => {
    const line = String(p.text).split(/\n/).find(l => TB_TEXT.headingInfo(TB_TEXT.clean(l))?.type === 'lesson');
    if (!line) return null;
    const info = TB_TEXT.headingInfo(TB_TEXT.clean(line));
    // 编号取自标题本身；解析不到就留空，不用页序虚构 Lesson 编号
    return { pageNo: p.pageNo, title: info.title, number: info.number || '' };
  }).filter(Boolean);
  if (!lessons.length) return [];
  return lessons.map((x, i) => ({ id: `toc-${book.id}-l-auto-${i + 1}`, type: 'lesson', title: x.title, number: x.number, startPage: x.pageNo, endPage: lessons[i + 1] ? lessons[i + 1].pageNo - 1 : null, partId: '', order: i + 1 }));
}

/* ---------------- OCR JSON ---------------- */
/* 华研外语《专四词汇 8000》扫描页专用结构化识别提示词。
   单一真源：tools/gemini-real-test.mjs 会按正则提取本常量，保证真实测试与应用使用完全相同的提示词。
   约束：本模板字符串内不得出现反引号或 ${，以便被外部脚本安全提取。 */
const TB_OCR_PROMPT = `你是英语词汇教材数字化专家，正在处理《华研外语 专四词汇 8000》的扫描页。
必须先判定页面类型，再按真实版面抽取词条，最后只输出一个严格 JSON 对象。

【第一步 页面类型判定】
pageType 只能取以下值之一：
- vocabulary_lesson：词汇正文页，含完整词条（单词、音标、词性、英文释义、中文释义、例句）
- wordlist_preview：仅含「本期词汇汇总」预习词表且没有正文词条的页面
- toc：目录页
- exam_exercise：典型考题、练习、自测、答案与解析页
- cognitive_wordlist：书后认知词汇简表
- appendix：附录（词根词缀表、热词等）
- index：单词索引
- cover_frontmatter：封面、版权页、前言、使用说明
- other

判定规则：
1. 只有 pageType 为 vocabulary_lesson 时，entries 才允许有词条；其余页面 entries 必须是空数组 []。
2. 本书 Lesson 首页常见「本期词汇汇总」预习词表（只有单词、没有音标和释义）与下方双栏正文词条并存。这种情况下 pageType 判为 vocabulary_lesson，只抽取下方正文词条，预习词表里的单词不要作为词条输出。
3. 目录页把识别到的 Part、Lesson 标题与其印刷起始页码写入 toc，entries 为空。
4. 考试练习、自测题、答案解析、附录、索引、页眉、页脚、书眉、页码、栏目标签、分隔线、章末小结一律不得作为词条。
5. 不要把「Part I」「Lesson 1」等标题行、词表列号、复选框、页码识别成单词。

【第二步 版面与阅读顺序】
- 本书正文为左右双栏。先按页面中线区分左栏与右栏。
- column 取值："left" | "right" | "single"。
- 阅读顺序：先左栏从上到下，再右栏从上到下。originalOrder 从 1 开始按这个顺序连续编号。
- 每个词条的所有字段必须来自同一栏的同一块，严禁把左栏的单词与右栏的音标、释义错配。
- 单栏页面 column 填 "single"。

【第三步 词条字段】
每个词条对象必须包含以下 16 个键，一个都不能省略：
pageNumber, printedPageNumber, lesson, part, column, originalOrder,
word, phonetic, partOfSpeech, englishDefinition, chineseMeaning,
example, mnemonic, derivatives, confidence, needsReview
还可附加：continuesToNextColumn, continuesFromPreviousColumn, continuesToNextPage, continuesFromPrevious, bbox, uncertain

字段说明：
- pageNumber：PDF 页序号（整数）
- printedPageNumber：书上印刷页码（整数）；看不到填 null
- lesson：所属课程标题，例如 "Lesson 1"；本页无法判定时填 null，禁止按页序虚构课程名或编号
- part：所属 Part 标题；无法判定时填 null
- column：left / right / single
- originalOrder：本页按版面阅读顺序的整数序号
- word：英文单词或词组，原样抄录，不纠正拼写、不改大小写、不补全被遮挡的字母
- phonetic：IPA 音标，保留斜杠、重音符号、长音符号与 ɑ æ ə ʌ ɪ ʊ ɒ ɔ θ ð ʃ ʒ ŋ 等特殊字符，不要转写成 ASCII，不要猜测。字段内只放音标本体：不得混入词性（vt./n.）、英文释义或中文；同一词有动名词两个读音时，写成 "/ɪksˈtrækt/；/ˈekstrækt/" 并列格式，不要夹带词性标签
- partOfSpeech：词性缩写，如 n. / v. / vt. / vi. / adj. / adv. / prep. / phr.
- englishDefinition：英文释义
- chineseMeaning：只放中文释义，不得混入英文例句、英文释义或题号；英文例句统一放 example
- example：例句（若有英文例句与中文翻译，合并为一个字符串）
- mnemonic：助记、词根词缀、记忆提示
- derivatives：派生词、同根词、相关搭配
- confidence：0 到 1 之间，仅表示你对该词条抄录清晰度的自我判断，不是教材的真实准确率
- needsReview：布尔值；只要有字段为 null、字迹不清、跨栏或跨页存疑、或任何不确定，就设为 true

【最重要的规则】
1. 只抄录图片中确实看得见的内容。无法确定或看不清的字段一律填 null。
2. 严禁为了填满字段而猜测、补全、翻译、推断或编造任何内容。
3. 严禁虚构课程名称、Lesson 编号、Part 结构、印刷页码或音标。
4. 页眉、页脚、书眉、页码、栏目名不得进入词条。
5. 页面内若出现「专四真题」「真题」「练习」「自测」等标注框或灰色/浅蓝色阴影框，框内的题目、选项、译文、解析一律不得作为词条。
6. 一个词条只输出一次，不要按字母顺序重排。
7. word 必须是真正的词头：单独成行、字体加粗或明显区别于正文、位于音标之前，并与紧随其后的词性、释义构成同一词条块。
8. 页面顶部若直接以释义、例句、①②③编号或词性缩写（vt./n./ad.）开头、且没有加粗词头，这是上一栏或上一页的延续内容：不得创建词条，最多并入上一个词条并设 continuesFromPrevious 为 true。
9. 中文译文、完整例句、题目选项、语法说明、短语片段一律不得作为 word；拿不准就跳过，不要凑数。

【跨栏词条（本书真实存在）】
- 本书双栏排版中，个别词条的标题在左栏底部、而其释义或例句在右栏顶部继续（典型形态：左栏底部只有单词与音标、可能带助记，右栏顶部紧接着是 vt. 释义与例句）。
- 这类内容属于一个词条，不是两个：只输出一个词条对象，column 填标题所在栏（left），把右栏顶部延续的释义、例句合并进同一对象，continuesToNextColumn 设为 true，needsReview 设为 true。
- 严禁因为跨栏而把同一个单词重复输出成两个词条。
- 【规则优先级】上文"页首延续内容不建词条"只适用于不属于任何词条的孤立延续段；若右栏顶部的延续释义明确属于左栏底部那个词条（同一单词、语义连续），必须并入该词条对象，不得跳过、不得丢弃、也不得新建。
- 无法判断是否跨栏时，两侧都保留、都设 needsReview 为 true，交给人工确认。

【跨页词条】
- 若本页最后一个词条在页尾被截断、明显将在下一页继续：该词条 continuesToNextPage 设为 true，needsReview 设为 true。
- 若本页开头的文字明显是上一页词条的延续：首个词条 continuesFromPrevious 设为 true，needsReview 设为 true，且不要为延续部分单独创建新词条。
- 无法判断时保持 false 并把 needsReview 设为 true，交给人工确认。

【第四步 页面边缘可见文字（用于本地跨页筛选，不额外调用图像复核）】
除了词条之外，必须另外原样抄录本页可见的边缘文字，供系统判断是否疑似跨页续接：
- pageTopText：本页最顶部（含左右两栏各自最上方）能看见的文字片段，按左栏→右栏顺序拼接；只看得见文字，不要推测。
- pageBottomText：本页最底部（含左右两栏各自最下方）能看见的文字片段，按左栏→右栏顺序拼接；只看得见文字，不要推测。
- unmatchedEdgeText：属于「没有独立词头、也没有并入任何词条」的页首/页尾残留文字（释义、例句、编号、词性缩写等），原样列出；没有则填空数组。
注意：
1. 这三项是对可见区域的抄录，不是翻译、不是补全、不是重新组织；一个字都不许编造。
2. 页顶若是上一页/上一栏的续文，即使判断不出归属，也必须抄进 pageTopText 与 unmatchedEdgeText，严禁因为「没有词头」而丢弃。
3. 页尾若明显话没说完（停在逗号、半个词、半个中文词），必须原样抄进 pageBottomText。
4. 不要把页眉页脚、印刷页码、栏目标签抄进去。

【输出格式】只输出一个 JSON 对象，不要 Markdown 代码块，不要解释文字：
{
  "pageNumber": 6,
  "printedPageNumber": 1,
  "pageType": "vocabulary_lesson",
  "layout": "double",
  "headings": ["Part I 核心词汇", "Lesson 1"],
  "pageTopText": "左栏顶部可见文字… 右栏顶部可见文字…",
  "pageBottomText": "左栏底部可见文字… 右栏底部可见文字…",
  "unmatchedEdgeText": [],
  "entries": [
    {
      "pageNumber": 6,
      "printedPageNumber": 1,
      "lesson": "Lesson 1",
      "part": "Part I 核心词汇",
      "column": "left",
      "originalOrder": 1,
      "word": "abandon",
      "phonetic": "/əˈbændən/",
      "partOfSpeech": "vt.",
      "englishDefinition": "to leave someone or something completely",
      "chineseMeaning": "放弃；抛弃",
      "example": "He abandoned his car in the snow.",
      "mnemonic": null,
      "derivatives": null,
      "confidence": 0.9,
      "needsReview": false,
      "continuesToNextPage": false,
      "continuesFromPrevious": false
    }
  ],
  "toc": [ {"type": "part|lesson", "title": "Part I 核心词汇", "number": "1", "printedPage": 1} ],
  "continuation": { "firstEntryContinuesFromPrevious": false, "lastEntryContinuesToNextPage": false }
}
上面的词条只是字段格式示例，不是本页实际内容，不要照抄它的取值。`;

function tbOcrPrompt() { return TB_OCR_PROMPT; }

/* 16 个必需字段 -> 内部字段的别名映射（同时兼容旧版桥接 JSON） */
const TB_FIELD_ALIASES = {
  pageNumber: ['pageNumber', 'page'],
  printedPageNumber: ['printedPageNumber', 'printedPage'],
  lesson: ['lesson', 'lessonTitle'],
  part: ['part', 'partTitle'],
  column: ['column', 'col'],
  originalOrder: ['originalOrder', 'order', 'no'],
  word: ['word', 'english', 'headword'],
  phonetic: ['phonetic', 'ipa'],
  partOfSpeech: ['partOfSpeech', 'pos'],
  englishDefinition: ['englishDefinition', 'definition'],
  chineseMeaning: ['chineseMeaning', 'meaning', 'chinese'],
  example: ['example', 'exampleSentence'],
  mnemonic: ['mnemonic', 'memoryTip'],
  derivatives: ['derivatives', 'related'],
  confidence: ['confidence', 'score'],
  needsReview: ['needsReview', 'review']
};

function tbPick(obj, names) {
  for (const n of names) {
    if (Object.prototype.hasOwnProperty.call(obj, n)) {
      const v = obj[n];
      if (v === null || v === undefined) return null;
      if (typeof v === 'string') return v.trim() === '' ? null : v.trim();
      return v;
    }
  }
  return null;
}

const TB_COLUMN_RANK = c => c === 'left' ? 0 : c === 'single' ? 1 : c === 'right' ? 2 : 1;

// 词头合法性：保守拦截「上一栏延续的释义 / 真题框译文 / 例句片段」被当成词条。
// 只拦明显不是词头的（多词小写短语且完全没有音标与词性），正常单词与带音标的词组一律放行。
function tbIsPlausibleHeadword(word, phonetic, pos) {
  const w = String(word || '').trim();
  if (!w || w.length > 48) return false;
  if (/[\u4e00-\u9fa5]/.test(w)) return false;
  if (/[.;!?。；！？]/.test(w)) return false;
  if (!/^[A-Za-z][A-Za-z'’\-()\/ ]*$/.test(w)) return false;
  const tokens = w.split(/\s+/).filter(Boolean);
  const hasPhonetic = !!String(phonetic || '').trim();
  const hasPos = !!String(pos || '').trim();
  if (tokens.length >= 3 && !hasPhonetic && !hasPos) return false;
  if (tokens.length >= 2 && !hasPhonetic
    && tokens.every(t => /^(the|a|an|of|or|and|as|be|to|in|on|for|with|that|this|is|are|was|were|it|at|by|from)$/i.test(t))) return false;
  return true;
}

/* 上下文判定：只有「同一个 PDF 页、同一本教材、同一个 Lesson」才允许
   按 word 合并分段输出。以下任一明确冲突即视为不同词条记录，必须各自保留：
   - 不同 PDF 页（含跨页续接，交由 tbResolveCrossPage 用双向证据单独处理）
   - 不同 Lesson / 课程 ID
   - 不同教材 ID
   两侧都为空视为「未知」，不判冲突，保持原有单页跨栏合并行为。 */
function tbMergeContextOk(a, b) {
  const differs = (x, y) => {
    const s1 = String(x == null ? '' : x).trim().toLowerCase();
    const s2 = String(y == null ? '' : y).trim().toLowerCase();
    return !!s1 && !!s2 && s1 !== s2;
  };
  if (differs(a.bookId, b.bookId)) return false;
  if (differs(a.pageNumber, b.pageNumber) || differs(a.pageNo, b.pageNo)) return false;
  if (differs(a.lessonId, b.lessonId)) return false;
  if (differs(a.lessonFromModel, b.lessonFromModel)) return false;
  return true;
}

// 跨栏重复词条合并：同一个 word 被模型分成多段输出时，不新建词条，
// 而是把各段非空字段合并进信息量最大的一段；字段冲突与合并结果一律标记人工确认。
// 注意：合并范围严格限制在「上下文一致」的子组内，绝不因为英文 word 相同
// 就删除不同页面 / 不同 Lesson / 不同教材中的原书来源。
function tbMergeDuplicateEntries(entries, opts = {}) {
  const FIELDS = ['phonetic', 'pos', 'meaning', 'definition', 'example', 'mnemonic', 'derivatives'];
  const wordGroups = new Map();
  entries.forEach((e, i) => {
    const key = String(e.word || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!key) return;
    if (!wordGroups.has(key)) wordGroups.set(key, []);
    wordGroups.get(key).push({ e, i });
  });
  const out = [];
  let duplicatesMerged = 0, contextKept = 0;
  const keptReasons = [];
  for (const [word, arr] of wordGroups) {
    // 先按上下文切分为若干互不冲突的子组
    const buckets = [];
    for (const item of arr) {
      let hit = null;
      for (const b of buckets) {
        if (b.every(x => tbMergeContextOk(x.e, item.e))) { hit = b; break; }
      }
      if (hit) hit.push(item);
      else buckets.push([item]);
    }
    if (buckets.length > 1) {
      contextKept += arr.length - buckets.length;
      keptReasons.push({ word, segments: arr.length, kept: buckets.length,
        reason: 'different-page-or-lesson-or-book' });
    }
    for (const sub of buckets) {
      if (sub.length === 1) { out.push(sub[0].e); continue; }
      duplicatesMerged += sub.length - 1;
      const score = (x) => FIELDS.filter(f => String(x.e[f] || '').trim()).length;
      const main = sub.slice().sort((a, b) => (score(b) - score(a))
        || (TB_COLUMN_RANK(a.e.column) - TB_COLUMN_RANK(b.e.column)) || (a.i - b.i))[0].e;
      const conflicts = [];
      for (const { e } of sub) {
        if (e === main) continue;
        for (const f of FIELDS) {
          const a = String(main[f] || '').trim(), b = String(e[f] || '').trim();
          if (!a && b) main[f] = e[f];
          else if (a && b && a !== b) conflicts.push(f);
        }
        if (!main.lessonFromModel && e.lessonFromModel) main.lessonFromModel = e.lessonFromModel;
        if (!main.partFromModel && e.partFromModel) main.partFromModel = e.partFromModel;
        if (main.printedPage == null && e.printedPage != null) main.printedPage = e.printedPage;
        if (!main.lessonTitle && e.lessonTitle) main.lessonTitle = e.lessonTitle;
        if (!main.bbox && e.bbox) main.bbox = e.bbox;
      }
      const first = sub.slice().sort((a, b) => (TB_COLUMN_RANK(a.e.column) - TB_COLUMN_RANK(b.e.column)) || (a.i - b.i))[0].e;
      main.column = first.column;
      main.originalOrder = first.originalOrder;
      main.continuesToNextColumn = main.continuesToNextColumn || sub.some(x => x.e.continuesToNextColumn);
      main.continuesFromPreviousColumn = main.continuesFromPreviousColumn || sub.some(x => x.e.continuesFromPreviousColumn);
      main.crossColumnMerged = true;
      main.mergedSegments = sub.length;
      main.conflicts = conflicts;
      main.mergeScope = 'same-page-same-lesson';
      main.needsReview = true;
      main.modelConfidence = Math.min(main.modelConfidence == null ? 0.6 : main.modelConfidence, 0.7);
      main.confidence = main.modelConfidence;
      main.nullFields = [...new Set([...(main.nullFields || []), ...FIELDS.filter(f => !String(main[f] || '').trim())])];
      out.push(main);
    }
  }
  // 保留原始相对顺序，避免打乱版面阅读次序
  out.sort((a, b) => (a._i == null ? 0 : a._i) - (b._i == null ? 0 : b._i));
  return { entries: out, duplicatesMerged, contextKept, keptReasons, scope: opts.scope || 'context-aware' };
}

function tbParseOcrJson(text, pageNo, book) {
  let obj = null;
  const s = String(text || '').replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
  try { obj = JSON.parse(s); }
  catch (e) {
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) { try { obj = JSON.parse(s.slice(a, b + 1)); } catch (e2) { } }
  }
  if (!obj || typeof obj !== 'object') throw new Error('AI 返回内容不是可解析的 JSON 对象');
  const pages = Array.isArray(obj.pages) ? obj.pages : (Array.isArray(obj) ? obj : [obj]);
  const pg = pages.find(p => p && +p.pageNumber === +pageNo) || pages[0] || {};
  const pageType = String(tbPick(pg, ['pageType', 'type'])
    || (Array.isArray(pg.toc) && pg.toc.length ? 'toc' : 'vocabulary_lesson'));
  // 非词汇正文页一律不产生词条：考试练习、附录、索引、目录、封面不得被当成词条
  const isVocab = pageType === 'vocabulary_lesson';
  const rawEntries = isVocab ? (pg.entries || pg.items || pg.results || []) : [];
  let noWordSkipped = 0;
  const rejected = [];
  // 跨页续接片段：被词头过滤器判定为非词头、但模型明确标记了「续上页/续下页」的文本。
  // 这些文本不能直接丢弃，否则上一页词条的释义会在合并时丢失。
  const continuationFragments = [];
  const entries = [];
  (Array.isArray(rawEntries) ? rawEntries : []).forEach((e, i) => {
    if (!e || typeof e !== 'object') { noWordSkipped++; return; }
    const word = tbPick(e, TB_FIELD_ALIASES.word);
    if (word == null || !/[A-Za-z]/.test(String(word))) {
      // 模型有时把页首续接内容输出成 word=null、只带 example/释义 的条目（如 p16）。
      // 这类内容属于上一页末词条，不能计入「漏词」，也不能丢弃。
      const cpPrev = !!(e.continuesFromPrevious || e.continuesPrevPage);
      const cpNext = !!(e.continuesToNextPage || e.continuesNextPage);
      const hasText = !!(tbPick(e, TB_FIELD_ALIASES.chineseMeaning) || tbPick(e, TB_FIELD_ALIASES.englishDefinition) || tbPick(e, TB_FIELD_ALIASES.example));
      if (hasText) {
        // 保留原文。没有续接标记的（如 p23 同一词条的多段释义）标为 unassigned，
        // 不猜测归属、不建词条，交由人工校对，避免直接丢失英文/中文释义。
        continuationFragments.push({
          word: '', column: ['left', 'right', 'single'].includes(String(e.column || '').toLowerCase()) ? String(e.column).toLowerCase() : '',
          originalOrder: Number.isFinite(+e.originalOrder) ? +e.originalOrder : null,
          continuesFromPrevious: cpPrev, continuesToNextPage: cpNext,
          meaning: tbPick(e, TB_FIELD_ALIASES.chineseMeaning) || '',
          definition: tbPick(e, TB_FIELD_ALIASES.englishDefinition) || '',
          example: tbPick(e, TB_FIELD_ALIASES.example) || '',
          sourceText: e.sourceText || '',
          unassigned: !(cpPrev || cpNext)
        });
        rejected.push({ word: '(no-headword)', reason: (cpPrev || cpNext) ? 'continuation-fragment' : 'unassigned-fragment' });
      } else noWordSkipped++;
      return;
    }
    // 先做词头合法性判断：上一栏延续的释义、真题框译文、例句片段都不是词条。
    // 另外：模型明确标记「续上页」且完全没有音标、没有词性的项，即使形似单词
    // （如 p22 页首被误切成 "different"），也只是上页释义的续接片段，不能新建词条。
    const _ph = tbPick(e, TB_FIELD_ALIASES.phonetic);
    const _pos = tbPick(e, TB_FIELD_ALIASES.partOfSpeech);
    const _contPrev = !!(e.continuesFromPrevious || e.continuesPrevPage);
    const _looksFragment = _contPrev && !String(_ph || '').trim() && !String(_pos || '').trim();
    if (_looksFragment || !tbIsPlausibleHeadword(word, _ph, _pos)) {
      const reason = _looksFragment ? 'continuation-fragment' : 'not-headword';
      rejected.push({ word: String(word).slice(0, 48), reason });
      // 若模型明确标记为跨页/跨栏续接，保留这段原文，供合并上一页词条时使用
      const fragPrev = !!(e.continuesFromPrevious || e.continuesPrevPage);
      const fragNext = !!(e.continuesToNextPage || e.continuesNextPage);
      if (fragPrev || fragNext) {
        continuationFragments.push({
          word: String(word).slice(0, 80),
          column: ['left', 'right', 'single'].includes(String(e.column || '').toLowerCase()) ? String(e.column).toLowerCase() : '',
          originalOrder: Number.isFinite(+e.originalOrder) ? +e.originalOrder : null,
          continuesFromPrevious: fragPrev, continuesToNextPage: fragNext,
          meaning: tbPick(e, TB_FIELD_ALIASES.chineseMeaning) || '',
          definition: tbPick(e, TB_FIELD_ALIASES.englishDefinition) || '',
          example: tbPick(e, TB_FIELD_ALIASES.example) || '',
          sourceText: e.sourceText || String(word)
        });
      }
      return;
    }

    const nullFields = [];
    const val = (name) => { const v = tbPick(e, TB_FIELD_ALIASES[name]); if (v == null) nullFields.push(name); return v; };
    const pNumber = val('pageNumber');
    const printed = val('printedPageNumber');
    const lesson = val('lesson');
    const part = val('part');
    const columnRaw = val('column');
    const column = ['left', 'right', 'single'].includes(String(columnRaw || '').toLowerCase()) ? String(columnRaw).toLowerCase() : '';
    const originalOrder = val('originalOrder');
    const phonetic = val('phonetic');
    const pos = val('partOfSpeech');
    const definition = val('englishDefinition');
    const meaning = val('chineseMeaning');
    const example = val('example');
    const mnemonic = val('mnemonic');
    const derivatives = val('derivatives');
    const rawConf = val('confidence');
    const modelNeedsReview = tbPick(e, TB_FIELD_ALIASES.needsReview);

    let conf = rawConf == null ? null : Number(rawConf);
    if (!Number.isFinite(conf)) conf = null;
    if (conf != null && conf > 1) conf = conf / 100;
    if (conf != null) conf = clamp(conf, 0, 1);

    const continuesToNextPage = !!(e.continuesToNextPage || e.continuesNextPage);
    const continuesFromPrevious = !!(e.continuesFromPrevious || e.continuesPrevPage);
    const continuesToNextColumn = !!(e.continuesToNextColumn || e.continuesNextColumn);
    const continuesFromPreviousColumn = !!(e.continuesFromPreviousColumn || e.continuesPrevColumn);
    const criticalNull = ['phonetic', 'partOfSpeech', 'chineseMeaning'].filter(k => nullFields.includes(k));
    const needsReview = !!modelNeedsReview || conf == null || (conf != null && conf < 0.8)
      || criticalNull.length > 0 || continuesToNextPage || continuesFromPrevious
      || continuesToNextColumn || continuesFromPreviousColumn;
    const ordNum = Number.isFinite(+originalOrder) && +originalOrder > 0 ? +originalOrder : null;

    entries.push({
      _i: i,
      word: String(word), phonetic: phonetic == null ? '' : String(phonetic),
      pos: pos == null ? '' : String(pos), meaning: meaning == null ? '' : String(meaning),
      definition: definition == null ? '' : String(definition),
      example: example == null ? '' : String(example),
      mnemonic: mnemonic == null ? '' : String(mnemonic),
      derivatives: derivatives == null ? '' : String(derivatives),
      column, originalOrder: ordNum, order: ordNum || i + 1,
      pageNumber: Number.isFinite(+pNumber) ? +pNumber : pageNo,
      printedPage: Number.isFinite(+printed) ? +printed : null,
      lessonFromModel: lesson == null ? '' : String(lesson),
      partFromModel: part == null ? '' : String(part),
      bbox: e.bbox || e.position || null,
      // 模型置信度单独保留，绝不作为真实准确率使用
      confidence: conf == null ? 0.6 : conf, modelConfidence: conf,
      needsReview, nullFields, continuesToNextPage, continuesFromPrevious,
      continuesToNextColumn, continuesFromPreviousColumn,
      uncertain: e.uncertain || e.uncertainCharacters || [],
      lessonTitle: (pg.headings || []).find(h => /lesson|unit|课/i.test(String(h))) || '',
      sourceText: e.sourceText || ''
    });
  });
  // 同一 word 被模型拆成多段（跨栏/跨页）时合并为一条，并强制人工确认
  const mergeResult = tbMergeDuplicateEntries(entries);
  const finalEntries = mergeResult.entries;
  // 按真实版面确定阅读顺序：先左栏，再单栏，最后右栏；各栏内按 originalOrder
  finalEntries.sort((a, b) => (TB_COLUMN_RANK(a.column) - TB_COLUMN_RANK(b.column))
    || ((+a.order || 0) - (+b.order || 0)));
  finalEntries.forEach((e, i) => { e.order = i + 1; delete e._i; });

  // 页内跨栏续接：右栏顶部的片段属于本页左栏最后一个词条（如 p11 objection、
  // p13 respectable、p15 feast、p21 comparative）。它不是新词条，必须并回左栏词条，
  // 否则例句/释义会缺一截。
  continuationFragments.forEach(f => {
    if (!f.continuesFromPrevious || f.column !== 'right') return;
    const lefts = finalEntries.filter(e => e.column === 'left');
    const host = lefts[lefts.length - 1];
    if (!host) return;
    const extra = String(f.example || '').trim() || String(f.meaning || '').trim();
    if (extra && !String(host.example || '').includes(extra)) {
      host.example = [String(host.example || '').trim(), extra].filter(Boolean).join(' ');
    }
    if (!String(host.meaning || '').trim() && f.meaning) host.meaning = f.meaning;
    host.crossColumnContinued = true;
    host.crossColumnFragment = {
      text: String(extra || f.sourceText || ''),
      column: 'right',
      originalOrder: f.originalOrder != null ? f.originalOrder : null
    };
    host.needsReview = true;
    f.handledAs = 'cross-column';
    f.hostWord = host.word;
  });

  const cont = pg.continuation || {};
  const printedPageRaw = tbPick(pg, ['printedPageNumber', 'printedPage']);
  return {
    entries: finalEntries,
    printedPage: Number.isFinite(+printedPageRaw) ? +printedPageRaw
      : (finalEntries.find(e => e.printedPage != null) || {}).printedPage || null,
    headings: pg.headings || [], toc: pg.toc || [], layout: pg.layout || '',
    pageType, rawEntryCount: Array.isArray(rawEntries) ? rawEntries.length : 0,
    duplicatesRemoved: mergeResult.duplicatesMerged,
    duplicatesMerged: mergeResult.duplicatesMerged,
    contextKept: mergeResult.contextKept || 0,
    rejected, continuationFragments, noWordSkipped,
    unassignedFragmentCount: continuationFragments.filter(f => f.unassigned).length,
    continuation: {
      firstEntryContinuesFromPrevious: !!(cont.firstEntryContinuesFromPrevious || finalEntries[0]?.continuesFromPrevious),
      lastEntryContinuesToNextPage: !!(cont.lastEntryContinuesToNextPage || finalEntries[finalEntries.length - 1]?.continuesToNextPage)
    },
    /* 第四步新增：页顶/页底可见文字与「未匹配」边缘片段。
     * 这些是逐字抄录的原文，不是推测；旧数据没有这些字段时保持 null/[]，
     * 本地跨页筛选会自动回退到「续接标志 + 下页片段」规则。 */
    pageTopText: pg.pageTopText == null ? null : String(pg.pageTopText),
    pageBottomText: pg.pageBottomText == null ? null : String(pg.pageBottomText),
    unmatchedEdgeText: Array.isArray(pg.unmatchedEdgeText)
      ? pg.unmatchedEdgeText.map(x => (x == null ? '' : String(x))).filter(Boolean) : []
  };
}

/* Gemini 真实调用用量统计：只记录本机观测到的请求数与服务端返回的 token 数，
   单价由用户填写，不内置可能过时的价格；本统计与「识别准确率」完全无关。 */
const GEMINI_TIMEOUT_MS = 120000;
// 实测 gemini-3.5-flash-lite 不接受 thinkingConfig，且 400 错误文本不含该字段名。
// 一旦某模型确认拒绝，就记住，后续页不再发送该字段，避免每页白跑一次 400。
/* 哪些模型拒绝 thinkingConfig：按模型记忆到 localStorage，
   否则每开一个新会话都要先吃一次 400 再重试。 */
const GEMINI_NO_THINKING = new Set((() => {
  try { return JSON.parse(localStorage.getItem('evlab.gemini.noThinking') || '[]'); } catch (e) { return []; }
})());
function tbRememberNoThinking(model) {
  if (!model) return;
  GEMINI_NO_THINKING.add(model);
  try { localStorage.setItem('evlab.gemini.noThinking', JSON.stringify([...GEMINI_NO_THINKING])); } catch (e) { }
}
const tbSleep = ms => new Promise(r => setTimeout(r, ms));
function tbPromptHash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }

const GeminiUsage = {
  key() { return 'evlab.gemini.usage.' + todayKey(); },
  get() { try { return JSON.parse(localStorage.getItem(this.key()) || '{}'); } catch (e) { return {}; } },
  _save(all) { try { localStorage.setItem(this.key(), JSON.stringify(all)); } catch (e) { } },
  blank() { return { requests: 0, promptTokens: 0, candidateTokens: 0, thoughtTokens: 0, totalTokens: 0 }; },
  recordRequest(model) {
    const all = this.get(); const rec = all[model] || this.blank();
    rec.requests++; all[model] = rec; this._save(all); return rec;
  },
  recordTokens(usage, model) {
    if (!usage || typeof usage !== 'object') return;
    const all = this.get(); const rec = all[model] || this.blank();
    rec.promptTokens += +(usage.promptTokenCount || 0);
    rec.candidateTokens += +(usage.candidatesTokenCount || 0);
    rec.thoughtTokens += +(usage.thoughtsTokenCount || 0);
    rec.totalTokens += +(usage.totalTokenCount || 0);
    all[model] = rec; this._save(all);
  },
  totals() {
    let requests = 0, totalTokens = 0;
    Object.values(this.get()).forEach(r => { requests += r.requests || 0; totalTokens += r.totalTokens || 0; });
    return { requests, totalTokens };
  },
  estimate(remainingPages, pricePerMillion) {
    const t = this.totals();
    if (!t.requests || !t.totalTokens) return null;
    const perRequest = t.totalTokens / t.requests;
    const projected = perRequest * remainingPages;
    return {
      observedRequests: t.requests, observedTokens: t.totalTokens,
      tokensPerRequest: Math.round(perRequest), projectedTokens: Math.round(projected),
      projectedCost: Number.isFinite(+pricePerMillion) ? +(projected / 1e6 * +pricePerMillion).toFixed(4) : null
    };
  }
};

async function tbGeminiPage(page, book, imageDataUrl, opts = {}) {
  const key = KeyStore.get('gemini');
  if (!key) throw new Error('缺少 Gemini API Key。请先在 OCR 设置中填写，或改用本地 PaddleOCR/外部桥接。');
  if (!SETTINGS.allowCloudUpload) throw new Error('当前设置为仅本地处理，已阻止上传云端。');
  const base = (SETTINGS.geminiEndpoint || '').replace(/\/+$/, '');
  const model = SETTINGS.geminiModel;
  const status = (stage, msg) => {
    TB_RUNTIME.message = msg;
    if (typeof opts.onStatus === 'function') { try { opts.onStatus(stage, msg); } catch (e) { } }
  };
  const timeoutMs = Math.max(15000, +opts.timeoutMs || GEMINI_TIMEOUT_MS);
  /* 纯词表页（书后认知词表等）：只有单词/音标/词性/释义，没有例句。
     仍要例句会让模型空转甚至编造，输出暴涨、单页超过 10 分钟。 */
  const compactHint = SETTINGS.siliconflowCompact
    ? '\n\n【纯词表页】本页只有单词、音标、词性、中文释义，没有例句。englishDefinition、example、synonyms、antonyms 等字段一律填空字符串，不要编造；仍按原 JSON 结构输出。'
    : '';
  const promptText = tbOcrPrompt() + compactHint + (opts.columnHint ? ('\n\n【补充】' + opts.columnHint) : '');
  status('preparing', `P${page.pageNo}：准备页面图像（保留音标细节）…`);
  // 真实扫描页约 2480×3510；缩到 1600 长边会让 IPA 小字不可读，这里保留较高分辨率
  const prepared = await IMG.downscale(imageDataUrl, 2600);
  const body = {
    contents: [{ role: 'user', parts: [{ text: promptText }, { inline_data: { mime_type: 'image/jpeg', data: prepared.split(',')[1] } }] }],
    generationConfig: {
      temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 16384,
      // 抄录型任务不需要思考链；关闭后同样的页面可快数倍。
      // 已确认拒绝该字段的模型不再携带，避免每页都先吃一次 400。
      ...(GEMINI_NO_THINKING.has(model) ? {} : { thinkingConfig: { thinkingBudget: 0 } })
    }
  };
  // API Key 仅通过 x-goog-api-key 请求头传递，不写入 URL 查询参数：
  // 避免密钥出现在代理日志、浏览器历史、错误上报的 URL 中。
  const url = `${base}/models/${encodeURIComponent(model)}:generateContent`;
  let payload = JSON.stringify(body);
  const started = Date.now();
  let data = null, out = '', attempts = 0, lastErr = null;

  for (attempts = 1; attempts <= 4; attempts++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    status('requesting', attempts === 1
      ? `P${page.pageNo}：正在向 ${model} 发送真实页面图像（第 1 次）…`
      : `P${page.pageNo}：第 ${attempts} 次重试，正在发送…`);
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: payload, signal: ctrl.signal
      });
    } catch (e) {
      clearTimeout(timer);
      const isTimeout = e.name === 'AbortError';
      lastErr = new Error(isTimeout
        ? `Gemini 请求超时（${Math.round(timeoutMs / 1000)} 秒）。请检查网络或稍后重试。`
        : '无法连接 Gemini API：网络不可达、代理阻断或跨域被拒。请检查 API 地址与网络。');
      if (attempts < 4) { status('retry', `P${page.pageNo}：${isTimeout ? '超时' : '网络失败'}，等待后重试…`); await tbSleep(2500 * attempts); continue; }
      throw lastErr;
    }
    clearTimeout(timer);
    OcrCalls.inc('gemini');
    GeminiUsage.recordRequest(model);
    if (res.status === 429 || res.status >= 500) {
      const t = await res.text().catch(() => '');
      lastErr = new Error(handleApiError(res.status, t, 'Gemini'));
      if (attempts < 4) {
        const ra = parseInt(res.headers.get('retry-after') || '0', 10);
        status('retry', `P${page.pageNo}：${res.status === 429 ? '额度或限流' : '服务端错误'}，等待后重试…`);
        await tbSleep(Math.max(2500, ra > 0 ? ra * 1000 : 3000 * attempts));
        continue;
      }
      throw lastErr;
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      // 部分模型（实测 gemini-3.5-flash-lite）拒绝 thinkingConfig，且错误文本只写
      // "Request contains an invalid argument."、不含 thinking 字样。因此只要返回 400
      // 且请求仍带该字段，就无条件去掉重试一次，不再依赖错误文本匹配。
      if (res.status === 400 && body.generationConfig.thinkingConfig) {
        delete body.generationConfig.thinkingConfig;
        tbRememberNoThinking(model);   // 记住该模型不接受思考配置，后续页直接不发
        payload = JSON.stringify(body);
        status('retry', `P${page.pageNo}：该模型不接受思考配置，改用默认参数重试…`);
        if (attempts < 4) { await tbSleep(600); continue; }
      }
      throw new Error(handleApiError(res.status, t, 'Gemini'));
    }
    status('waiting', `P${page.pageNo}：已连接，等待 ${model} 返回识别结果…`);
    try { data = await res.json(); }
    catch (e) { throw new Error('Gemini 返回的不是合法 JSON：' + e.message); }
    break;
  }
  if (!data) throw lastErr || new Error('Gemini 没有返回数据');

  const usage = data.usageMetadata || null;
  GeminiUsage.recordTokens(usage, model);
  if (!body.generationConfig.thinkingConfig) tbRememberNoThinking(model);
  out = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  if (!out) throw new Error('Gemini 没有返回文本。可能被安全策略拦截或模型不支持该图片，请查看原始返回。');
  status('parsing', `P${page.pageNo}：解析结构化词条…`);
  let parsed = null;
  try { parsed = tbParseOcrJson(out, page.pageNo, book); }
  catch (e) {
    /* 解析失败也要保留模型原文，否则事后无法判断是截断、跑题还是格式跑偏。 */
    const err = new Error(e.message);
    err.raw = out;
    throw err;
  }
  status('done', `P${page.pageNo}：完成（${parsed.pageType}），${parsed.entries.length} 个词条`);
  return {
    raw: out, parsed, method: 'gemini', confidence: avg(parsed.entries.map(e => e.confidence)),
    model, usage, attempts, elapsedMs: Date.now() - started, pageType: parsed.pageType,
    finishReason: data.candidates?.[0]?.finishReason || ''
  };
}

/* 硅基流动单页识别：与 Gemini 共用同一份提示词（tbOcrPrompt）、同一解析器（tbParseOcrJson）、
 * 同一跨页处理，只是模型与计费通道不同。参数取真实实测值：max_tokens 8192、温度 0，
 * 超时至少 180 秒（真实教材 p13 单页耗时 139.6 秒）。 */
async function tbSiliconFlowPage(page, book, imageDataUrl, opts = {}) {
  if (SETTINGS.localOnly) throw new Error('当前为纯本地模式，已拒绝云端调用。');
  if (!SETTINGS.allowCloudUpload) throw new Error('当前设置为仅本地处理，已阻止上传云端。');
  if (!KeyStore.get('siliconflow') && !sfProxy()) throw new Error('硅基流动未配置：请在「OCR 工作台」填写 API Key，或配置本地代理。');
  /* 预算硬闸门：达到上限必须停止调用，不能等跑完才发现超支。 */
  if (typeof OcrBudget !== 'undefined') {
    const bud = OcrBudget.status();
    if (!bud.ok) throw new Error(`已达今日预算上限（${Number(bud.limit).toLocaleString()} tokens），已停止调用硅基流动。请调整上限或明天再跑。`);
  }
  const model = String(SETTINGS.siliconflowModel || '').trim();
  if (!model) throw new Error('未选择视觉模型：请先在「OCR 工作台」拉取模型列表，或手填模型名。');
  if (typeof tbVisionModel === 'function' && !tbVisionModel(model)) throw new Error('该模型名不含视觉能力标识，已拒绝作为 OCR 候选：' + model);
  const status = (stage, msg) => {
    TB_RUNTIME.message = msg;
    if (typeof opts.onStatus === 'function') { try { opts.onStatus(stage, msg); } catch (e) { } }
  };
  const promptText = tbOcrPrompt() + (opts.columnHint ? ('\n\n【补充】' + opts.columnHint) : '');
  const maxSide = Math.max(1200, +SETTINGS.siliconflowMaxSide || 2600);
  status('preparing', `P${page.pageNo}：准备页面图像（长边 ${maxSide}px）…`);
  const prepared = await IMG.downscale(imageDataUrl, maxSide);
  const started = Date.now();
  const r = await sfFetchJson('/chat/completions', {
    model, temperature: 0, max_tokens: Math.max(2048, +SETTINGS.siliconflowMaxTokens || 8192),
    messages: [{
      role: 'user', content: [
        { type: 'text', text: promptText },
        { type: 'image_url', image_url: { url: prepared } }
      ]
    }]
  }, {
    timeoutMs: Math.max(180000, +SETTINGS.siliconflowTimeoutMs || 0),
    retries: Math.max(1, +SETTINGS.siliconflowRetries || 0),
    onAttempt: ({ phase, attempt, total, status: code }) => {
      if (phase === 'request') status('requesting', attempt === 1
        ? `P${page.pageNo}：正在向 ${model} 发送真实页面图像（第 1 次）…`
        : `P${page.pageNo}：第 ${attempt}/${total} 次尝试，正在发送…`);
      else if (phase === 'retry') status('retry', `P${page.pageNo}：HTTP ${code}，第 ${attempt}/${total} 次后重试…`);
      else if (phase === 'timeout') status('retry', `P${page.pageNo}：超时，第 ${attempt}/${total} 次后重试…`);
    }
  });
  OcrCalls.inc('siliconflow');
  const usage = r.json.usage || null;
  OcrUsage.add('siliconflow', usage);
  const msg = (r.json.choices && r.json.choices[0] && r.json.choices[0].message) || {};
  let out = String(msg.content || '');
  /* 少数模型把正文放在 reasoning_content 而 content 为空；只在 content 为空时兜底，不覆盖正常输出 */
  if (!out.trim() && msg.reasoning_content) out = String(msg.reasoning_content);
  if (!out.trim()) throw new Error('硅基流动没有返回文本。可能被安全策略拦截或模型不支持该图片。');
  status('parsing', `P${page.pageNo}：解析结构化词条…`);
  let parsedSf = null;
  try { parsedSf = tbParseOcrJson(out, page.pageNo, book); }
  catch (e) {
    /* 解析失败也要保留模型原文：密集页常见输出被截断，没有原文就无法判断。 */
    const err = new Error(e.message);
    err.raw = out;
    throw err;
  }
  const parsed = parsedSf;
  status('done', `P${page.pageNo}：完成（${parsed.pageType}），${parsed.entries.length} 个词条`);
  return {
    raw: out, parsed, method: 'siliconflow', confidence: avg(parsed.entries.map(e => e.confidence)),
    model, usage, attempts: r.attempts, elapsedMs: Date.now() - started, pageType: parsed.pageType,
    finishReason: (r.json.choices && r.json.choices[0] && r.json.choices[0].finish_reason) || ''
  };
}

async function tbPaddlePage(page, book, imageDataUrl) {
  const url = SETTINGS.paddleUrl;
  if (!url) throw new Error('未配置本地 PaddleOCR 服务地址');
  const blob = dataUrlToBlob(await IMG.downscale(imageDataUrl, 1800));
  const fd = new FormData(); fd.append('file', blob, `page-${page.pageNo}.jpg`);
  let res;
  try { res = await fetch(url, { method: 'POST', body: fd }); }
  catch (e) { throw new Error('无法连接本地 OCR 服务。请确认服务已启动并允许 CORS。'); }
  if (!res.ok) throw new Error(`本地 OCR 返回 HTTP ${res.status}`);
  const data = await res.json();
  const lines = [];
  const walk = (node) => {
    if (!node) return;
    if (typeof node === 'string') { lines.push(node); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node.text) lines.push(node.text);
    else if (node.rec_text) lines.push(node.rec_text);
    else if (node.ParsedText) lines.push(node.ParsedText);
  };
  walk(data.items || data.result || data.results || data);
  const text = lines.join('\n');
  if (!text.trim()) throw new Error('本地 OCR 没有返回文字');
  const layout = { lines: text.split(/\n/).map((t, i) => ({ text: t, x: 0, y: 10000 - i * 10, cx: 0, width: 1000 })), width: 1000, height: 1200 };
  const entries = tbParseEntriesFromLines(layout.lines, { width: 1000, height: 1200 }, book);
  return { raw: text, parsed: { entries: entries.map((e, i) => ({ ...e, order: i + 1 })), printedPage: null, headings: [], toc: [] }, method: 'paddle' };
}

async function tbSpacePage(page, book, imageDataUrl) {
  const key = KeyStore.get('ocrspace');
  if (!key) throw new Error('缺少 OCR.space API Key');
  if (!SETTINGS.allowCloudUpload) throw new Error('当前设置为仅本地处理，已阻止上传云端。');
  const fd = new FormData();
  fd.append('apikey', key); fd.append('language', 'eng'); fd.append('isOverlayRequired', 'true'); fd.append('OCREngine', '2'); fd.append('scale', 'true');
  fd.append('base64Image', await IMG.downscale(imageDataUrl, 1500));
  const res = await fetch(SETTINGS.ocrSpaceEndpoint || 'https://api.ocr.space/parse/image', { method: 'POST', body: fd });
  OcrCalls.inc('ocrspace');
  const data = await res.json().catch(() => null);
  if (!data || data.IsErroredOnProcessing) throw new Error('OCR.space 识别失败：' + (data?.ErrorMessage || '未知错误'));
  const text = (data.ParsedResults || []).map(r => r.ParsedText || '').join('\n');
  if (!text.trim()) throw new Error('OCR.space 没有识别到文字');
  const entries = tbParseEntriesFromLines(text.split(/\n/).map((t, i) => ({ text: t, x: 0, y: 10000 - i * 10, cx: 0, width: 1000 })), { width: 1000, height: 1200 }, book);
  return { raw: text, parsed: { entries: entries.map((e, i) => ({ ...e, order: i + 1 })), printedPage: null, headings: [], toc: [] }, method: 'ocrspace' };
}

async function tbRecognizePage(book, page, provider, opts = {}) {
  const image = await TB.pageImage(page.id);
  if (!image) throw new Error('页面图片缺失，请重新导入 PDF');
  if (provider === 'gemini') return tbGeminiPage(page, book, image, opts);
  if (provider === 'siliconflow') return tbSiliconFlowPage(page, book, image, opts);
  if (provider === 'paddle') return tbPaddlePage(page, book, image);
  if (provider === 'space') return tbSpacePage(page, book, image);
  throw new Error('该识别方式需要手动桥接或逐页录入');
}

/* 跨页词条处理：仅在模型明确给出「上页未结束 + 本页续前页」且单词一致时合并，
   其余情况一律保留两条并标 needsReview / crossPagePending，交人工确认，绝不猜测合并。 */
async function tbResolveCrossPage(book, prevNo, curNo, curFragments) {
  if (!prevNo || !curNo || prevNo === curNo) return { merged: 0, pending: 0 };
  const all = await TB.entries(book.id);
  const prev = all.filter(e => e.pageNo === prevNo).sort((a, b) => (a.order || 0) - (b.order || 0));
  const cur = all.filter(e => e.pageNo === curNo).sort((a, b) => (a.order || 0) - (b.order || 0));
  const tail = prev[prev.length - 1], head = cur[0];
  if (!tail) return { merged: 0, pending: 0 };
  // 页首续接片段：模型明确标记「续上页」但被判定为非词头的文本（如 p25「up to your face」）。
  // 它不是独立词条，但属于上一页末词条的连续内容，必须并入上一页词条而不是丢弃。
  let frags = Array.isArray(curFragments) ? curFragments : null;
  if (!frags) {
    const pages = await TB.pages(book.id);
    const curPage = pages.find(p => p.pageNo === curNo);
    frags = (curPage && Array.isArray(curPage.continuationFragments)) ? curPage.continuationFragments : [];
  }
  const headFrag = frags.find(f => f.continuesFromPrevious && f.handledAs !== 'cross-column') || null;

  if (headFrag) {
    // 只补非空字段，绝不覆盖已有释义；把片段原文完整留档
    if (!String(tail.meaning || '').trim() && headFrag.meaning) tail.meaning = headFrag.meaning;
    if (!String(tail.definition || '').trim() && headFrag.definition) tail.definition = headFrag.definition;
    if (!String(tail.example || '').trim() && headFrag.example) tail.example = headFrag.example;
    if (!String(tail.sourceText || '').trim() && headFrag.sourceText) tail.sourceText = headFrag.sourceText;
    tail.continuesToNextPage = false;
    tail.crossPageMerged = true;
    tail.crossPagePages = [prevNo, curNo];
    tail.crossPageFragment = headFrag;
    tail.mergedSegments = (tail.mergedSegments || 1) + 1;
    tail.needsReview = true;
    tail.confirmed = false;
    await TB.saveEntries([tail]);
    // 本页第一个正常词条是另一个词，保留它，只标记待确认
    if (head) {
      head.needsReview = true; head.crossPagePending = true; head.crossPagePages = [prevNo, curNo];
      await TB.saveEntries([head]);
    }
    return { merged: 0, fragmentMerged: 1, pending: 1, word: String(tail.word || ''),
      fragment: headFrag.word, pages: [prevNo, curNo] };
  }

  if (!head) {
    // 没有独立首词条也无片段，说明上页末词条在本页无内容可续，仅解除标记
    if (tail.continuesToNextPage) { tail.continuesToNextPage = false; await TB.saveEntries([tail]); }
    return { merged: 0, pending: 0 };
  }
  const oneSided = tail.continuesToNextPage || head.continuesFromPrevious;
  if (!oneSided) return { merged: 0, pending: 0 };
  const linked = tail.continuesToNextPage && head.continuesFromPrevious;
  const sameWord = String(tail.word || '').toLowerCase().trim() === String(head.word || '').toLowerCase().trim();
  if (!linked || !sameWord) {
    tail.needsReview = true; head.needsReview = true;
    tail.crossPagePending = true; head.crossPagePending = true;
    tail.crossPagePages = [prevNo, curNo]; head.crossPagePages = [prevNo, curNo];
    await TB.saveEntries([tail, head]);
    return { merged: 0, pending: 1, word: String(tail.word || ''),
      reason: !linked ? 'one-sided-continuation-marker' : 'different-headword' };
  }
  const MERGE_FIELDS = ['phonetic', 'pos', 'meaning', 'definition', 'example', 'mnemonic', 'derivatives'];
  // 合并前先快照两段原文，保证任何一侧的中英文释义都不会在合并中丢失
  const beforeTail = snapshotCrossPageFields(tail);
  const beforeHead = snapshotCrossPageFields(head);
  const conflicts = [];
  MERGE_FIELDS.forEach(k => {
    const a = String(tail[k] || '').trim(), b = String(head[k] || '').trim();
    if (!a && b) tail[k] = head[k];
    else if (a && b && a !== b) {
      // 不丢弃任一侧释义：主记录保留较完整一段，另一段存进 crossPageSegments
      conflicts.push(k);
      if (b.length > a.length) tail[k] = head[k];
    }
  });
  tail.continuesToNextPage = false;
  tail.crossPageMergedFrom = curNo;
  tail.crossPagePages = [prevNo, curNo];       // 保留所有相关页码
  tail.crossPageSegments = [
    { pageNo: prevNo, word: String(tail.word || ''), fields: beforeTail },
    { pageNo: curNo, word: String(head.word || ''), fields: beforeHead }
  ];
  tail.crossPageConflicts = conflicts;
  tail.crossPageMerged = true;
  tail.needsReview = true;       // 合并结果必须人工确认
  tail.confirmed = false;
  await TB.saveEntries([tail]);
  await TB.deleteEntries([head.id]);
  return { merged: 1, pending: 0, word: String(tail.word || ''), pages: [prevNo, curNo], conflicts };
}
function snapshotCrossPageFields(e) {
  const out = {};
  ['phonetic', 'pos', 'meaning', 'definition', 'example', 'mnemonic', 'derivatives', 'column', 'originalOrder']
    .forEach(k => { out[k] = e[k] == null ? '' : e[k]; });
  return out;
}

/* ---------------- 分批任务 ---------------- */
function tbJobProgress(job) {
  return job.total ? Math.round((job.processed / job.total) * 100) : 0;
}

async function tbStartJob(book, pageNos, opts = {}) {
  if (TB_RUNTIME.busy) throw new Error('已有识别任务正在运行，请先暂停或等待完成。');
  const provider = opts.provider || SETTINGS.ocrProvider || 'gemini';
  if (!['gemini', 'siliconflow', 'paddle', 'space'].includes(provider)) throw new Error('教材批量结构化识别支持 Gemini、硅基流动、PaddleOCR 或 OCR.space；桥接与手动模式请逐页识别。');
  const job = {
    id: TB.newId('job'), bookId: book.id, kind: 'ocr', provider, status: 'running',
    pageNos: pageNos.slice(), total: pageNos.length, processed: 0, success: 0, failed: 0,
    batchSize: clamp(+opts.batchSize || 5, 1, 20), currentPage: null, currentBatch: 0, errors: [],
    crossPage: { merged: 0, pending: 0 }, callStage: '', callMessage: '',
    _force: !!opts.force, startedAt: Date.now(), updatedAt: Date.now()
  };
  STATE.bookjobs = STATE.bookjobs.filter(j => !(j.bookId === book.id && j.status === 'running'));
  STATE.bookjobs.push(job);
  await DB.put('bookjobs', job);
  TB_RUNTIME.jobId = job.id; TB_RUNTIME.paused = false; TB_RUNTIME.cancelled = false; TB_RUNTIME.busy = true; TB_RUNTIME.message = '';
  tbRunJob(job, book, pageNos);
  return job;
}

async function tbRunJob(job, book, pageNos) {
  try {
  const pages = await TB.pages(book.id);
  const list = pageNos.map(n => pages.find(p => p.pageNo === n)).filter(Boolean);
  let sinceRecount = 0, lastOcrPageNo = null;
  for (const page of list) {
    if (TB_RUNTIME.cancelled) { job.status = 'cancelled'; break; }
    if (TB_RUNTIME.paused) { job.status = 'paused'; break; }
    if (!TB_RUNTIME.jobId || TB_RUNTIME.jobId !== job.id) break;
    if ((page.ocrStatus === 'done' || page.ocrStatus === 'text') && !job._force) {
      job.processed++; job.success++; job.updatedAt = Date.now(); await DB.put('bookjobs', job); tbNotifyJob(job); continue;
    }
    job.currentPage = page.pageNo;
    job.updatedAt = Date.now();
    TB_RUNTIME.message = `正在识别第 ${page.pageNo} 页（${job.processed + 1}/${job.total}）`;
    tbNotifyJob(job, true);
    try {
      if (page.hasText && !page.isToc && !job._force) {
        const srcLines = Array.isArray(page.lines) && page.lines.length ? page.lines : (page.text || '').split(/\n/).map((t, i) => ({ text: t, x: 0, y: 10000 - i * 10, cx: 0, width: 1000 }));
        const parsed = tbParseEntriesFromLines(srcLines, { width: page.width || 1000, height: page.height || 1200 }, book);
        await tbSavePageEntries(book, page, parsed, 'text', 0.96);
        page.ocrStatus = 'text'; page.ocrMethod = 'text'; page.entriesCount = parsed.length;
      } else {
        const r = await tbRecognizePage(book, page, job.provider, {
          onStatus: (stage, msg) => {
            job.callStage = stage; job.callMessage = msg; job.currentPage = page.pageNo;
            job.updatedAt = Date.now(); tbNotifyJob(job, true);
          }
        });
        await tbSavePageEntries(book, page, r.parsed.entries, r.method, r.parsed.confidence || null);
        page.ocrStatus = 'done'; page.ocrMethod = r.method; page.ocrRaw = (r.raw || '').slice(0, 200000);
        page.entriesCount = r.parsed.entries.length;
        page.printedPage = r.parsed.printedPage || page.printedPage;
        page.confidence = avg(r.parsed.entries.map(e => e.confidence));
        page.error = '';
        const structured = r.method === 'gemini' || r.method === 'siliconflow';
        if (structured) {
          // 完整原始模型返回单独落盘（不截断），供事后复算与人工核对
          page.ocrRawFull = r.raw || '';
          page.pageType = r.pageType;
          page.continuationFragments = Array.isArray(r.parsed.continuationFragments) ? r.parsed.continuationFragments : [];
          const meta = {
            engine: r.method, model: r.model, usage: r.usage || null, attempts: r.attempts, elapsedMs: r.elapsedMs,
            pageType: r.pageType, finishReason: r.finishReason,
            rawEntryCount: r.parsed.rawEntryCount, duplicatesRemoved: r.parsed.duplicatesRemoved,
            noWordSkipped: r.parsed.noWordSkipped, continuation: r.parsed.continuation,
            promptHash: tbPromptHash(tbOcrPrompt())
          };
          if (r.method === 'gemini') { page.geminiRawFull = r.raw || ''; page.geminiMeta = meta; }
          else { page.siliconflowRawFull = r.raw || ''; page.siliconflowMeta = meta; }
          const cr = await tbResolveCrossPage(book, lastOcrPageNo, page.pageNo, r.parsed.continuationFragments || []);
          job.crossPage.merged += (cr.merged || 0) + (cr.fragmentMerged || 0);
          job.crossPage.pending += cr.pending || 0;
          lastOcrPageNo = page.pageNo;
          page.entriesCount = (await TB.entries(book.id)).filter(e => e.pageNo === page.pageNo).length;
        }
        if ((r.parsed.toc || []).length && !(book.toc || []).length) {
          book.toc = tbTocFromAi(book, r.parsed.toc, page);
          await TB.saveBook(book);
        }
      }
      page.updatedAt = Date.now();
      await TB.savePage(page);
      job.success++;
      sinceRecount++;
    } catch (e) {
      page.ocrStatus = 'failed'; page.error = e.message;
      if (e && e.raw) page.ocrRaw = String(e.raw).slice(0, 200000);
      page.updatedAt = Date.now();
      await TB.savePage(page);
      job.failed++;
      job.errors.push({ pageNo: page.pageNo, message: e.message });
      if (job.errors.length > 40) job.errors = job.errors.slice(-40);
    }
    job.processed++;
    job.currentBatch = Math.min(Math.ceil(job.total / job.batchSize), Math.ceil(job.processed / job.batchSize));
    job.updatedAt = Date.now();
    await DB.put('bookjobs', job);
    tbNotifyJob(job);
    if (sinceRecount >= 5) { sinceRecount = 0; await TB.recount(book); }
    await new Promise(r => setTimeout(r, 30));
  }
  if (job.status === 'running') job.status = TB_RUNTIME.cancelled ? 'cancelled' : 'done';
  job.currentPage = null; job.updatedAt = Date.now();
  await DB.put('bookjobs', job);
  await tbRenumberEntries(book);
  await TB.recount(book);
  TB_RUNTIME.busy = false; TB_RUNTIME.jobId = null;
  tbNotifyJob(job, true);
  renderRoute();
  } catch (e) {
    job.status = 'failed'; job.errors.push({ pageNo: 0, message: e.message }); job.updatedAt = Date.now();
    await DB.put('bookjobs', job).catch(() => {});
    TB_RUNTIME.busy = false; TB_RUNTIME.jobId = null;
    tbNotifyJob(job, true);
    toast('识别任务中止：' + e.message, 'bad', 5000);
  }
}

function tbTocFromAi(book, toc, page) {
  let partId = '';
  return toc.map((t, i) => {
    const type = t.type === 'part' ? 'part' : 'lesson';
    const id = `toc-${book.id}-${type}-ai-${i + 1}`;
    if (type === 'part') partId = id;
    // 目录给的是书内印刷页码，不能当作 PDF 页序号。没有可信 PDF 页映射时 startPage 留空，
    // 保持「待分配课程」状态，禁止按页序虚构课程起止页。
    const pdf = t.pdfPage != null ? +t.pdfPage : (t.page != null ? +t.page : null);
    return {
      id, type, title: t.title || `${type} ${i + 1}`, number: t.number || String(i + 1),
      startPage: Number.isFinite(pdf) && pdf > 0 ? pdf : null,
      tocPrintedPage: t.printedPage != null ? +t.printedPage : null,
      endPage: null, partId, order: i + 1
    };
  });
}

async function tbSavePageEntries(book, page, parsedEntries, method, confidence) {
  const old = (await TB.entries(book.id)).filter(e => e.pageNo === page.pageNo);
  for (const e of old) { if (e.masterWordId) await TB.removeSource(e.masterWordId, e.id); }
  if (old.length) await TB.deleteEntries(old.map(e => e.id));
  const entries = (parsedEntries || []).map((e, i) => tbMakeEntry(book, page, { ...e, order: e.order || i + 1 }, i, method, confidence || e.confidence));
  entries.forEach(e => { e.confirmed = false; e.masterWordId = ''; });
  // 按 TOC 页码归属
  entries.forEach(e => {
    const { lesson, part } = TB.lessonForPage(book, e.pageNo);
    if (lesson) { e.lessonId = lesson.id; e.lessonTitle = lesson.title; }
    if (part) { e.partId = part.id; e.partTitle = part.title; }
  });
  await TB.saveEntries(entries);
  return entries;
}

function tbNotifyJob(job, force) {
  if (typeof window.tbOnJobUpdate === 'function') {
    try { window.tbOnJobUpdate(job, force); } catch (e) { }
  }
}

function tbPauseJob(job) {
  if (TB_RUNTIME.jobId === job.id) TB_RUNTIME.paused = true;
  job.status = 'paused'; job.updatedAt = Date.now(); DB.put('bookjobs', job);
}

async function tbResumeJob(job) {
  if (TB_RUNTIME.busy) throw new Error('另一个识别任务正在运行');
  const book = TB.getBook(job.bookId);
  if (!book) throw new Error('教材不存在');
  const pages = await TB.pages(book.id);
  const remaining = job.pageNos.filter(n => {
    const p = pages.find(x => x.pageNo === n);
    return p && p.ocrStatus !== 'done' && p.ocrStatus !== 'text';
  });
  if (!remaining.length) { job.status = 'done'; job.processed = job.total; await DB.put('bookjobs', job); return job; }
  const doneCount = job.pageNos.length - remaining.length;
  job.processed = Math.max(job.processed || 0, doneCount);
  job.status = 'running'; job.total = job.pageNos.length; job.updatedAt = Date.now();
  await DB.put('bookjobs', job);
  TB_RUNTIME.jobId = job.id; TB_RUNTIME.paused = false; TB_RUNTIME.cancelled = false; TB_RUNTIME.busy = true;
  tbRunJob(job, book, remaining);
  return job;
}

async function tbRetryFailed(book, provider, batchSize) {
  const pages = (await TB.pages(book.id)).filter(p => p.ocrStatus === 'failed');
  if (!pages.length) throw new Error('没有失败页面');
  return tbStartJob(book, pages.map(p => p.pageNo), { provider, batchSize });
}

/* ---------------- CSV / JSON ---------------- */
function tbEntryFromRow(book, row, mapping, index) {
  const get = (f) => mapping[f] ? String(row[mapping[f]] == null ? '' : row[mapping[f]]).trim() : '';
  const word = get('word');
  if (!word) return null;
  let lesson = TB.lessons(book).find(l => TB.normalize(l.title) === TB.normalize(get('lesson')));
  if (!lesson && get('lesson')) {
    lesson = { id: `toc-${book.id}-l-import-${index}`, type: 'lesson', title: get('lesson'), number: String(index + 1), startPage: null, endPage: null, partId: '', order: (book.toc || []).length + 1 };
    book.toc = book.toc || []; book.toc.push(lesson);
  }
  const pageNo = +get('page') || 0;
  return {
    id: `${book.id}:e:import:${index}:${Math.random().toString(36).slice(2, 5)}`, bookId: book.id, pageNo,
    printedPage: +get('printedPage') || null, order: +get('order') || index + 1,
    word, phonetic: get('phonetic'), pos: get('pos'), meaning: get('meaning'), definition: get('definition'), level: get('level') || book.level || '',
    partId: lesson?.partId || '', partTitle: get('part'), lessonId: lesson?.id || '', lessonTitle: lesson?.title || get('lesson'),
    bbox: null, confidence: 1, needsReview: false, confirmed: true, provenance: 'csv', sourceText: '',
    masterWordId: '', ai: null, userEdited: false, createdAt: Date.now(), updatedAt: Date.now()
  };
}

async function tbRenumberEntries(book) {
  const entries = (await TB.entries(book.id, true)).slice().sort((a, b) => (a.pageNo - b.pageNo) || (a.order - b.order));
  let changed = 0;
  entries.forEach((e, i) => { if (e.order !== i + 1) { e.order = i + 1; changed++; } });
  if (changed) await TB.saveEntries(entries);
  return changed;
}

async function tbImportRows(book, rows, mapping) {
  const made = [];
  rows.forEach((r, i) => { const e = tbEntryFromRow(book, r, mapping, i); if (e) made.push(e); });
  if (!made.length) throw new Error('没有有效词条（至少需要单词列）');
  await TB.saveEntries(made);
  let merged = 0;
  for (const e of made) { await TB.mergeEntryToMaster(e, book); if (e.masterWordId) merged++; }
  await TB.saveBook(book);
  await tbRenumberEntries(book);
  await TB.recount(book);
  return { entries: made.length, merged };
}

/* ---------------- AI 补充 ---------------- */
async function tbClearAi(entry) {
  const w = entry.masterWordId ? wordById(entry.masterWordId) : null;
  if (w && w.aiAdded) {
    ['synonyms', 'antonyms', 'derivatives', 'collocations', 'errors'].forEach(k => {
      const rm = new Set(w.aiAdded[k] || []);
      w[k] = (w[k] || []).filter(x => !rm.has(x));
    });
    if (w.aiAdded.examples) w.examples = [];
    if (w.aiAdded.definition) w.definition = '';
    delete w.aiContent; delete w.aiAdded;
    await DB.put('words', w);
    const i = STATE.words.findIndex(x => x.id === w.id); if (i >= 0) STATE.words[i] = w;
  }
  delete entry.ai;
  await DB.put('bookentries', entry);
  return true;
}

async function clearWordAi(w) {
  if (!w) return false;
  if (w.aiAdded) {
    ['synonyms', 'antonyms', 'derivatives', 'collocations', 'errors'].forEach(k => {
      const rm = new Set(w.aiAdded[k] || []);
      w[k] = (w[k] || []).filter(x => !rm.has(x));
    });
    if (w.aiAdded.examples) w.examples = [];
    if (w.aiAdded.definition) w.definition = '';
  }
  delete w.aiContent; delete w.aiAdded;
  await DB.put('words', w);
  const i = STATE.words.findIndex(x => x.id === w.id); if (i >= 0) STATE.words[i] = w;
  for (const b of STATE.textbooks) {
    const es = await DB.byIndex('bookentries', 'bookId', b.id).catch(() => []);
    for (const e of es.filter(x => x.masterWordId === w.id && x.ai)) {
      delete e.ai; await DB.put('bookentries', e);
    }
  }
  return true;
}

async function tbEnrichEntries(book, entries) {
  const key = KeyStore.get('gemini');
  if (!key) throw new Error('缺少 Gemini API Key，无法补充学习内容。教材原文不受影响。');
  if (!SETTINGS.allowCloudUpload) throw new Error('当前设置为仅本地处理，已阻止发送给 Gemini。');
  const words = entries.map(e => e.word);
  const prompt = `你是英语词汇教学编辑。为下列单词补充学习内容，输出 JSON：{"items":[{"word":"...","definition":"英文释义","synonyms":["..."],"antonyms":["..."],"root":"词根词缀","derivatives":["..."],"collocations":["..."],"examples":[{"en":"...","zh":"..."}],"errors":["..."],"distinction":"易混词辨析"}]}。
要求：内容准确、简洁；不要修改单词拼写；无法确定的字段用空数组或空字符串。单词列表：${JSON.stringify(words)}`;
  const base = (SETTINGS.geminiEndpoint || '').replace(/\/+$/, '');
  const res = await fetch(`${base}/models/${encodeURIComponent(SETTINGS.geminiModel)}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json', maxOutputTokens: 4096 } })
  });
  OcrCalls.inc('gemini');
  if (!res.ok) { const t = await res.text().catch(() => ''); throw new Error(handleApiError(res.status, t, 'Gemini')); }
  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  let obj;
  try { obj = JSON.parse(stripFences(text)); }
  catch (e) { throw new Error('AI 补充返回的不是有效 JSON，教材原文未改变。可重试或更换模型。'); }
  const items = obj.items || obj;
  if (!Array.isArray(items)) throw new Error('AI 补充返回结构不正确（缺少 items 数组），教材原文未改变。');
  let n = 0;
  for (const e of entries) {
    const ai = (items || []).find(x => TB.normalize(x.word) === TB.normalize(e.word));
    if (!ai) continue;
    e.ai = { ...ai, generatedAt: Date.now(), model: SETTINGS.geminiModel };
    await DB.put('bookentries', e);
    if (e.masterWordId) {
      const w = wordById(e.masterWordId);
      if (w) {
        w.aiContent = { ...ai, generatedAt: Date.now(), source: 'ai' };
        const added = { synonyms: [], antonyms: [], derivatives: [], collocations: [], errors: [], examples: false, definition: false };
        if (!w.definition && ai.definition) { w.definition = ai.definition; added.definition = true; }
        ['synonyms', 'antonyms', 'derivatives', 'collocations', 'errors'].forEach(k => {
          const cur = new Set(w[k] || []);
          (Array.isArray(ai[k]) ? ai[k] : []).forEach(x => { if (x && !cur.has(x)) { cur.add(x); added[k].push(x); } });
          w[k] = Array.from(cur);
        });
        if (!w.root && ai.root) w.root = ai.root;
        if (!(w.examples || []).length && Array.isArray(ai.examples)) {
          const ex = ai.examples.filter(x => x && x.en);
          if (ex.length) { w.examples = ex; added.examples = true; }
        }
        w.aiAdded = added;
        await DB.put('words', w);
      }
    }
    n++;
  }
  return n;
}

/* ============================================================
   跨页边缘复核（独立阶段）
   ------------------------------------------------------------
   不依赖单页 OCR 的「页首是否有词头」判断。把相邻两页的边缘区域
   （上页左右栏底部、下页左右栏顶部）作为独立视觉任务交给模型核对，
   只做「是否有续接」的判定与原文抄录，不重做整页识别。
   ============================================================ */

const TB_EDGE_PROMPT = `你是英语词汇教材扫描页的「跨页边缘复核器」。你只核对相邻两页的边缘区域，不做整页识别。

【输入说明】
- 若干张局部图像，标注为区域 A/B/C/D：
  A = 上一页（PDF p{prev}）左栏底部；B = 上一页右栏底部
  C = 下一页（PDF p{cur}）左栏顶部；D = 下一页右栏顶部
- 同时给出「上一页末尾结构化词条」与「下一页已识别词条」的 JSON 片段。

【任务】
1. 逐字抄录 C、D 区域顶部所有可见文本（英文与中文都抄），按行保留原样；不要纠正拼写、不要润色。
2. 找出其中没有独立单词词头的文本：纯释义、例句、例句的中文译文、派生词行、义项编号（① ② ③）等。
3. 判断这些文本是否延续 A/B 区域中最后一个完整词条。依据必须写进 evidence，指出你看到的行（例如「C 首行是 B 末例句的中文译文，句子在前页被截断」）。
4. 检查 A/B 区域最后一个词条是否在本页内已经完整结束（词头、音标、词性、释义、例句、译文、派生都出现）。
5. 只有在存在清楚排版证据时才填写 candidatePreviousWord；证据不足必须填 null。绝不猜测归属。
6. 无法确认归属的文本完整放进 unassignedFragments，不得丢弃、不得改写、不得翻译。
7. 不得为了「看起来完整」而编造、补写、翻译或改写任何原文。图像里没有的文字一律不得出现。

【relation 口径】
- possible_continuation：有排版证据表明 C/D 顶部文本属于上页末词条（句子被页界截断、译文缺前半等）。
- completed_in_previous：上页末词条已完整结束，C/D 顶部是新词条或空白。
- new_entry：C/D 顶部有独立词头且带音标或词性，是新词条。
- uncertain：字迹不清或证据不足。

【输出】只输出 JSON，不要代码块、不要解释：
{
  "previousPage": <int>,
  "currentPage": <int>,
  "continuations": [
    {
      "sourcePage": <int>,
      "column": "left" | "right" | "single",
      "text": "逐字原文",
      "candidatePreviousWord": "entail" | null,
      "relation": "possible_continuation" | "completed_in_previous" | "new_entry" | "uncertain",
      "evidence": "具体依据，引用图像中看到的行",
      "confidence": 0.0,
      "needsReview": true
    }
  ],
  "unassignedFragments": [
    { "column": "left", "text": "逐字原文", "reason": "为什么无法归属" }
  ],
  "completedEntries": [
    { "word": "entail", "completedInPage": 6, "evidence": "例句英文与中文译文均在 B 区域出现" }
  ],
  "reviewRequired": true
}

【严禁】
- 严禁把上一页词条已经出现过的释义原样重复写进 continuations。
- 严禁把下一页的新词头（例如 bewilder）当成续接内容。
- 严禁输出图像中不存在的任何文字。`;

function tbEdgePrompt() { return TB_EDGE_PROMPT; }

/* 通用 Gemini JSON 调用（仅边缘复核使用，不改动 tbGeminiPage 的既有行为）。
   重试策略与主识别一致：429/5xx 退避、超时、400 thinkingConfig 回退。 */
async function tbGeminiJsonCall(body, opts = {}) {
  const key = KeyStore.get('gemini');
  if (!key) throw new Error('缺少 Gemini API Key。请先在 OCR 设置中填写。');
  if (!SETTINGS.allowCloudUpload) throw new Error('当前设置为仅本地处理，已阻止上传云端。');
  const base = (SETTINGS.geminiEndpoint || '').replace(/\/+$/, '');
  const model = opts.model || SETTINGS.geminiModel;
  const timeoutMs = Math.max(15000, +opts.timeoutMs || GEMINI_TIMEOUT_MS);
  const tag = opts.tag || 'gemini';
  const status = (stage, msg) => { if (typeof opts.onStatus === 'function') { try { opts.onStatus(stage, msg); } catch (e) { } } };
  const url = `${base}/models/${encodeURIComponent(model)}:generateContent`;
  let payload = JSON.stringify(body);
  const started = Date.now();
  let data = null, attempts = 0, lastErr = null;

  for (attempts = 1; attempts <= 4; attempts++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    status('requesting', `${tag}：第 ${attempts} 次请求…`);
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: payload, signal: ctrl.signal
      });
    } catch (e) {
      clearTimeout(timer);
      const isTimeout = e.name === 'AbortError';
      lastErr = new Error(isTimeout
        ? `${tag}：请求超时（${Math.round(timeoutMs / 1000)} 秒）`
        : `${tag}：无法连接 Gemini API（网络不可达、代理阻断或跨域被拒）`);
      if (attempts < 4) { status('retry', `${tag}：${isTimeout ? '超时' : '网络失败'}，等待后重试…`); await tbSleep(2500 * attempts); continue; }
      throw lastErr;
    }
    clearTimeout(timer);
    OcrCalls.inc('gemini');
    GeminiUsage.recordRequest(model);
    if (res.status === 429 || res.status >= 500) {
      const t = await res.text().catch(() => '');
      lastErr = new Error(handleApiError(res.status, t, 'Gemini'));
      if (attempts < 4) {
        const ra = parseInt(res.headers.get('retry-after') || '0', 10);
        status('retry', `${tag}：${res.status === 429 ? '额度或限流' : '服务端错误'}，等待后重试…`);
        await tbSleep(Math.max(2500, ra > 0 ? ra * 1000 : 3000 * attempts));
        continue;
      }
      throw lastErr;
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      if (res.status === 400 && body.generationConfig && body.generationConfig.thinkingConfig) {
        delete body.generationConfig.thinkingConfig;
        GEMINI_NO_THINKING.add(model);
        payload = JSON.stringify(body);
        status('retry', `${tag}：该模型不接受思考配置，改用默认参数重试…`);
        if (attempts < 4) { await tbSleep(600); continue; }
      }
      throw new Error(handleApiError(res.status, t, 'Gemini'));
    }
    status('waiting', `${tag}：已连接，等待返回…`);
    try { data = await res.json(); }
    catch (e) { throw new Error(`${tag}：返回的不是合法 JSON（${e.message}）`); }
    break;
  }
  if (!data) throw lastErr || new Error(`${tag}：没有返回数据`);

  const usage = data.usageMetadata || null;
  GeminiUsage.recordTokens(usage, model);
  if (!body.generationConfig.thinkingConfig) tbRememberNoThinking(model);
  const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  if (!text) throw new Error(`${tag}：没有返回文本（可能被安全策略拦截）`);
  return {
    text, usage, model, attempts,
    elapsedMs: Date.now() - started,
    finishReason: data.candidates?.[0]?.finishReason || ''
  };
}

/* 相邻页边缘复核：regions 为裁切图（含原始坐标），一次请求可含多张图。 */
async function tbGeminiEdgeReview(input, opts = {}) {
  const prevNo = input.prevPageNo, curNo = input.curPageNo;
  const parts = [{
    text: tbEdgePrompt().split('{prev}').join(String(prevNo)).split('{cur}').join(String(curNo))
      + `\n\n【上一页末尾结构化词条】\n${input.prevTailText || '(上一页无词条)'}`
      + `\n\n【下一页已识别词条】\n${input.curHeadText || '(下一页无词条)'}`
  }];
  (input.regions || []).forEach(r => {
    parts.push({
      text: `【区域 ${r.key}】${r.page === prevNo ? '上一页' : '下一页'} p${r.page} ${r.side === 'left' ? '左栏' : r.side === 'right' ? '右栏' : '单栏'}${r.edge === 'prevBottom' ? '底部' : '顶部'}；原始像素坐标 x=${r.x} y=${r.y} w=${r.w} h=${r.h}`
    });
    if (r.blank) parts.push({ text: '（该区域经墨迹检测为空白）' });
    else parts.push({ inline_data: { mime_type: r.mime || 'image/png', data: String(r.dataUrl || '').split(',')[1] || '' } });
  });
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 8192,
      ...(GEMINI_NO_THINKING.has(SETTINGS.geminiModel) ? {} : { thinkingConfig: { thinkingBudget: 0 } })
    }
  };
  const r = await tbGeminiJsonCall(body, { ...opts, tag: `边缘复核 p${prevNo}→p${curNo}` });
  // 解析失败时不丢弃原始返回：调用方需要原文来诊断与人工修复，直接抛错会让取证断链。
  let parsed = null, parseError = '';
  try { parsed = tbParseEdgeReview(r.text, prevNo, curNo); }
  catch (e) { parseError = e.message; }
  return { ...r, parsed, parseError };
}

function tbParseEdgeReview(text, prevNo, curNo) {
  let obj;
  try { obj = JSON.parse(stripFences(String(text || ''))); }
  catch (e) { throw new Error('边缘复核返回的不是有效 JSON：' + e.message); }
  if (!obj || typeof obj !== 'object') throw new Error('边缘复核返回结构无效');
  const norm = (v) => String(v == null ? '' : v).trim();
  const col = (v) => ['left', 'right', 'single'].includes(String(v || '').toLowerCase()) ? String(v).toLowerCase() : '';
  const REL = new Set(['possible_continuation', 'completed_in_previous', 'new_entry', 'uncertain']);

  const continuations = (Array.isArray(obj.continuations) ? obj.continuations : []).map(c => {
    const relation = REL.has(String(c && c.relation)) ? String(c.relation) : 'uncertain';
    const cand = norm(c && c.candidatePreviousWord);
    return {
      sourcePage: Number.isFinite(+(c && c.sourcePage)) ? +(c && c.sourcePage) : curNo,
      column: col(c && c.column),
      text: norm(c && c.text),
      // 只有 possible_continuation 才接受候选词，其余关系一律清空，避免误挂接
      candidatePreviousWord: relation === 'possible_continuation' ? cand : '',
      relation,
      evidence: norm(c && c.evidence),
      confidence: Number.isFinite(+(c && c.confidence)) ? clamp(+(c && c.confidence), 0, 1) : null,
      needsReview: !(c && c.needsReview === false)
    };
  }).filter(c => c.text);

  const unassignedFragments = (Array.isArray(obj.unassignedFragments) ? obj.unassignedFragments : []).map(u => ({
    column: col(u && u.column), text: norm(u && u.text), reason: norm(u && u.reason)
  })).filter(u => u.text);

  const completedEntries = (Array.isArray(obj.completedEntries) ? obj.completedEntries : []).map(e => ({
    word: norm(e && e.word),
    completedInPage: Number.isFinite(+(e && e.completedInPage)) ? +(e && e.completedInPage) : null,
    evidence: norm(e && e.evidence)
  })).filter(e => e.word);

  return {
    previousPage: Number.isFinite(+obj.previousPage) ? +obj.previousPage : prevNo,
    currentPage: Number.isFinite(+obj.currentPage) ? +obj.currentPage : curNo,
    continuations, unassignedFragments, completedEntries,
    reviewRequired: obj.reviewRequired !== false,
    counts: {
      continuations: continuations.length,
      possible: continuations.filter(c => c.relation === 'possible_continuation').length,
      withCandidate: continuations.filter(c => c.relation === 'possible_continuation' && c.candidatePreviousWord).length,
      unassigned: unassignedFragments.length,
      completed: completedEntries.length
    }
  };
}

/* 保守应用：只把「有候选词且与上页末词条一致」的续接原文挂到该词条上，
   补空字段不覆盖、追加原文不丢字；其余一律留在待人工队列，不猜、不删、不合并词条。 */
async function tbApplyEdgeReview(book, ctx, parsed, opts = {}) {
  const prevNo = ctx.prevPageNo, curNo = ctx.curPageNo;
  const all = await TB.entries(book.id);
  const prev = all.filter(e => e.pageNo === prevNo).sort((a, b) => (a.order || 0) - (b.order || 0));
  const tail = prev[prev.length - 1] || null;
  const pages = await TB.pages(book.id);
  const curPage = pages.find(p => p.pageNo === curNo) || null;

  let applied = 0;
  const pending = [];
  if (tail) {
    for (const c of parsed.continuations) {
      const sameWord = c.candidatePreviousWord && TB.normalize(c.candidatePreviousWord) === TB.normalize(tail.word);
      if (c.relation === 'possible_continuation' && sameWord) {
        tail.crossPageContinuations = Array.isArray(tail.crossPageContinuations) ? tail.crossPageContinuations : [];
        if (!tail.crossPageContinuations.some(x => x.text === c.text)) {
          tail.crossPageContinuations.push({
            fromPage: c.sourcePage === curNo ? c.sourcePage : curNo,
            column: c.column, text: c.text,
            evidence: c.evidence, confidence: c.confidence,
            relation: c.relation, source: 'gemini-edge', at: Date.now()
          });
        }
        if (!String(tail.example || '').trim()) tail.example = c.text;
        tail.needsReview = true;
        tail.confirmed = false;
        tail.crossPageReview = {
          prevPage: prevNo, curPage: curNo, at: Date.now(),
          model: opts.model || SETTINGS.geminiModel, evidence: c.evidence
        };
        applied++;
      } else {
        pending.push(c);
      }
    }
    if (applied) await TB.saveEntries([tail]);
  } else {
    pending.push(...parsed.continuations);
  }

  if (curPage) {
    curPage.edgeReview = {
      prevPageNo: prevNo, curPageNo: curNo, at: Date.now(),
      model: opts.model || SETTINGS.geminiModel,
      usage: opts.usage || null,
      raw: String(opts.raw || '').slice(0, 200000),
      parsed, applied, pending: pending.length,
      regions: (ctx.regions || []).map(r => ({
        key: r.key, page: r.page, side: r.side, edge: r.edge,
        x: r.x, y: r.y, w: r.w, h: r.h, blank: !!r.blank, sha256: r.sha256 || ''
      }))
    };
    await TB.savePage(curPage);
  }

  return {
    applied, pending: pending.length, tailWord: tail ? String(tail.word || '') : '',
    unassigned: parsed.unassignedFragments.length,
    pendingItems: pending
  };
}

/* ============================================================
   字段污染：检测 + 无损修正层
   ------------------------------------------------------------
   原则：
   - 原始 OCR 字段一律不改写；首次修正前把 7 个字段快照进 entry.originalFields。
   - 修正结果写 entry.correctedFields（展示与导出优先读它），原始永远可查。
   - 自动只做「结构化拆分」（音标/词性、例句/译文），状态标 pending 待人工确认；
     不自动改写语义内容，不编造英文释义。
   ============================================================ */

const TB_FIX_FIELDS = ['word', 'phonetic', 'pos', 'meaning', 'definition', 'example', 'exampleTranslation'];
const TB_POS_RE = '(?:vt|vi|v|n|a|adj|ad|adv|prep|conj|pron|num|art|int)\\.';

function tbHasCjk(s) { return /[\u4e00-\u9fa5]/.test(String(s == null ? '' : s)); }

function tbLatinRun(s) {
  const m = String(s == null ? '' : s).match(/[A-Za-z][A-Za-z'’\-]*(?:\s+[A-Za-z][A-Za-z'’\-]*)+/g) || [];
  return m.reduce((n, x) => Math.max(n, x.split(/\s+/).length), 0);
}

/* 返回该词条的字段问题清单；只诊断，不改数据。 */
function tbFieldIssues(e, ctx = {}) {
  const issues = [];
  const meaning = String(e.meaning || '');
  const phonetic = String(e.phonetic || '');
  const definition = String(e.definition || '');
  const example = String(e.example || '');
  const exampleTranslation = String(e.exampleTranslation || '');

  // 1) 中文释义字段里混入英文长句（连续 ≥4 个英文单词）
  if (meaning && tbLatinRun(meaning) >= 4) {
    issues.push({ field: 'meaning', type: 'latin-run-in-meaning', detail: '连续英文 ' + tbLatinRun(meaning) + ' 词', suggest: 'englishDefinition' });
  }
  // 2) 音标字段混入词性，或一词多音多词性未拆分
  if (phonetic && new RegExp('/[^/]*/\\s*' + TB_POS_RE, 'i').test(phonetic)) {
    issues.push({ field: 'phonetic', type: 'pos-in-phonetic', detail: phonetic.slice(0, 100), suggest: 'split-phonetic-variants' });
  }
  // 3) 英文释义字段混入中文
  if (definition && tbHasCjk(definition)) {
    issues.push({ field: 'definition', type: 'cjk-in-definition', detail: definition.slice(0, 100), suggest: 'meaning' });
  }
  // 4) 例句字段中英混排（应拆 example / exampleTranslation）
  if (example && tbHasCjk(example) && /[A-Za-z]{3,}/.test(example)) {
    issues.push({ field: 'example', type: 'mixed-example-translation', detail: example.slice(0, 100), suggest: 'exampleTranslation' });
  }
  // 5) 释义中夹带同页其他词条的词头（跨栏/跨页续接被塞进释义）
  const others = (ctx.siblings || [])
    .filter(x => x && x !== e && x.word && String(x.word).length >= 4)
    .map(x => String(x.word))
    .filter(w => new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(meaning));
  if (others.length) {
    issues.push({ field: 'meaning', type: 'foreign-headword-in-meaning', detail: others.join(','), suggest: 'cross-column-continuation' });
  }
  // 6) 疑似截断：只有英文且以虚词结尾
  if (meaning && !tbHasCjk(meaning) && /\b(?:into|of|to|the|a|an|and|or|for|with|from|in|on|by)\s*$/i.test(meaning.trim())) {
    issues.push({ field: 'meaning', type: 'possible-truncation', detail: meaning.slice(-40), suggest: 'manual' });
  }
  // 7) 例句字段为空但已有中英混排释义，提示拆分收益
  if (!example && !exampleTranslation && /[\u4e00-\u9fa5]/.test(meaning) && /[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(meaning)) {
    issues.push({ field: 'meaning', type: 'example-inside-meaning', detail: '释义内含英文例句', suggest: 'manual-split' });
  }
  return issues;
}

function tbSnapshotOriginalFields(e) {
  if (!e.originalFields) {
    e.originalFields = {};
    TB_FIX_FIELDS.forEach(k => { e.originalFields[k] = e[k] == null ? '' : e[k]; });
    e.originalSnapshotAt = Date.now();
  }
  return e.originalFields;
}

/* 展示/导出取值：修正值优先，原始永远保留在 originalFields。 */
function tbEffective(e, field) {
  const c = e && e.correctedFields;
  if (c && Object.prototype.hasOwnProperty.call(c, field)) return c[field];
  return e ? (e[field] == null ? '' : e[field]) : '';
}

async function tbApplyFieldFix(entry, patch, meta = {}) {
  tbSnapshotOriginalFields(entry);
  entry.correctedFields = entry.correctedFields || {};
  Object.keys(patch || {}).forEach(k => {
    if (k === 'phoneticVariants') { entry.phoneticVariants = patch[k] || []; return; }
    if (!TB_FIX_FIELDS.includes(k)) return;
    entry.correctedFields[k] = patch[k] == null ? '' : String(patch[k]);
    // 主字段同步为修正值，便于导出/听写/统计一致；原始值永久保留在 originalFields。
    entry[k] = entry.correctedFields[k];
  });
  entry.fieldFixStatus = meta.status || 'fixed';
  entry.fieldFixNote = meta.note || '';
  entry.fieldFixSource = meta.source || 'manual';
  entry.fieldFixAt = Date.now();
  entry.userEdited = true;
  entry.updatedAt = Date.now();
  await DB.put('bookentries', entry);
  return entry;
}

/* 结构拆分建议（不落库，供 UI 预填）：音标/词性、例句/译文。 */
function tbSuggestFieldSplit(e) {
  const patch = {};
  const ph = String(e.phonetic || '').trim();
  if (ph && new RegExp('/[^/]*/\\s*' + TB_POS_RE, 'i').test(ph)) {
    const re = new RegExp('(/[^/]*/)\\s*(' + TB_POS_RE + ')', 'gi');
    const variants = [];
    let m;
    while ((m = re.exec(ph))) variants.push({ phonetic: m[1], pos: m[2] });
    if (variants.length) {
      const rest = ph.replace(re, '').trim();
      patch.phonetic = /\/[^/]+\//.test(rest) ? rest : variants[0].phonetic;
      patch.phoneticVariants = variants;
      patch.pos = variants.map(v => v.pos).join(' / ') || String(e.pos || '');
    }
  }
  const ex = String(e.example || '').trim();
  if (ex && tbHasCjk(ex) && /[A-Za-z]{3,}/.test(ex)) {
    const segs = ex.split(/\s*\/\/\s*/);
    const ens = [], zhs = [];
    segs.forEach(seg => {
      const i = seg.search(/[\u4e00-\u9fa5]/);
      if (i > 0) {
        const en = seg.slice(0, i).trim();
        const zh = seg.slice(i).trim();
        if (/[A-Za-z]{3,}/.test(en)) { ens.push(en); zhs.push(zh); return; }
      }
      ens.push(seg.trim());
    });
    if (ens.length) patch.example = ens.filter(Boolean).join(' // ');
    if (zhs.length) patch.exampleTranslation = zhs.filter(Boolean).join(' // ');
  }
  return patch;
}

/* ============================================================
   词头证据判定：正确英文单词 != 独立词条
   ------------------------------------------------------------
   依据原书排版特征：词头位置、是否带音标/词性、是否有释义结构、
   是否只是别的词条释义/例句里的普通英文词。只标记，不删除。
   ============================================================ */
function tbHeadwordEvidence(e, ctx = {}) {
  const reasons = [];
  const word = String((e && e.word) || '').trim();
  const ph = String((e && e.phonetic) || '').trim();
  const pos = String((e && e.pos) || '').trim();
  let score = 0;
  if (!word) return { score: 99, reasons: ['空词头'], suspect: true };
  if (!ph) { score += 1; reasons.push('无音标'); }
  if (!pos) { score += 1; reasons.push('无词性'); }

  const low = word.toLowerCase();
  // 「出现在别的词条释义/例句里」只有在本身同时缺音标与词性时才作为证据，
  // 否则会把正常词条（如 conscious）误标——它的词恰好出现在由它拆出的可疑条目里。
  const lacksBoth = !ph && !pos;
  const inSiblings = lacksBoth && (ctx.siblings || []).some(s => {
    if (!s || s === e) return false;
    const hay = [s.definition, s.example, s.meaning, s.exampleTranslation].map(x => String(x || '').toLowerCase()).join(' ');
    return hay && new RegExp('\\b' + low.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(hay);
  });
  if (inSiblings) { score += 2; reasons.push('出现在同页其他词条的释义/例句中'); }

  if (/^[a-z]{2,12}$/.test(word)) { score += 0.5; reasons.push('纯小写普通词形'); }
  if (ctx.notAtColumnStart) { score += 0.5; reasons.push('不在栏首位置'); }

  return { score, reasons, suspect: score >= 2.5 };
}

/* 给一页的词条批量标注可疑词头（不删除、不改 word）。 */
async function tbMarkSuspectHeadwords(book, pageNo) {
  const all = await TB.entries(book.id);
  const page = all.filter(e => e.pageNo === pageNo);
  const byCol = { left: [], right: [], single: [], '': [] };
  page.forEach(e => (byCol[e.column] || byCol['']).push(e));
  const out = [];
  for (const e of page) {
    const colList = (byCol[e.column] || byCol['']).slice().sort((a, b) => (a.originalOrder || 0) - (b.originalOrder || 0));
    const idx = colList.findIndex(x => x.id === e.id);
    const ev = tbHeadwordEvidence(e, { siblings: page, notAtColumnStart: idx > 0 });
    if (ev.suspect) {
      e.suspectHeadword = true;
      e.headwordReasons = ev.reasons;
      e.headwordScore = ev.score;
      e.needsReview = true;
      e.confirmed = false;   // 绝不因「形似单词」就当已确认
      out.push({ id: e.id, word: e.word, score: ev.score, reasons: ev.reasons });
    }
  }
  if (out.length) await TB.saveEntries(page.filter(e => e.suspectHeadword));
  return out;
}

/* ============================================================
   校对页的用户动作（全部由人触发；不做自动猜测合并）
   ============================================================ */
async function tbAttachContinuationToEntry(entry, text, meta = {}) {
  const t = String(text || '').trim();
  if (!t) throw new Error('续接文本为空');
  entry.crossPageContinuations = Array.isArray(entry.crossPageContinuations) ? entry.crossPageContinuations : [];
  if (!entry.crossPageContinuations.some(x => x.text === t)) {
    entry.crossPageContinuations.push({
      text: t, fromPage: meta.fromPage || null, column: meta.column || '',
      evidence: meta.evidence || '', source: meta.source || 'manual', at: Date.now()
    });
  }
  entry.crossPageReviewedByUser = true;
  entry.crossPageReviewAt = Date.now();
  entry.updatedAt = Date.now();
  await DB.put('bookentries', entry);
  return entry;
}

async function tbReviewFragment(page, fragIndex, action, meta = {}) {
  const fr = Array.isArray(page.continuationFragments) ? page.continuationFragments : [];
  if (!fr[fragIndex]) throw new Error('片段不存在');
  fr[fragIndex].reviewAction = action;          // attached | independent | invalid | kept
  fr[fragIndex].reviewedAt = Date.now();
  fr[fragIndex].reviewNote = meta.note || '';
  if (meta.hostEntryId) fr[fragIndex].hostEntryId = meta.hostEntryId;
  if (action === 'invalid') { fr[fragIndex].invalid = true; fr[fragIndex].invalidReason = meta.note || ''; }
  page.continuationFragments = fr;
  await TB.savePage(page);
  return fr[fragIndex];
}

async function tbCreateEntryFromFragment(book, page, frag) {
  const text = String((frag && (frag.text || frag.meaning || frag.definition || frag.example)) || '').trim();
  if (!text) throw new Error('片段没有可用的文本');
  const entry = tbMakeEntry(book, page, {
    word: String((frag && frag.word) || '').trim() || '待命名片段',
    phonetic: '', pos: '', meaning: (frag && frag.meaning) || '', definition: (frag && frag.definition) || '',
    example: (frag && frag.example) || '', column: (frag && frag.column) || '',
    originalOrder: frag && frag.originalOrder != null ? frag.originalOrder : null,
    needsReview: true, confidence: 0.3, sourceText: text, pageType: 'vocabulary_lesson'
  }, 999, 'manual-fragment', 0.3);
  entry.needsReview = true;
  entry.confirmed = false;
  entry.createdFromFragment = true;
  const { lesson, part } = TB.lessonForPage(book, page.pageNo);
  if (lesson) { entry.lessonId = lesson.id; entry.lessonTitle = lesson.title; }
  if (part) { entry.partId = part.id; entry.partTitle = part.title; }
  await TB.saveEntries([entry]);
  return entry;
}

async function tbSetHeadwordVerdict(entry, verdict, note = '') {
  entry.headwordVerdict = verdict;              // 'entry' | 'not-entry'
  entry.headwordVerdictAt = Date.now();
  entry.headwordVerdictNote = note;
  if (verdict === 'not-entry') { entry.notEntry = true; entry.confirmed = false; }
  else { entry.notEntry = false; entry.needsReview = false; }
  await DB.put('bookentries', entry);
  return entry;
}

/* ============================================================
   数据清洗与正式候选词库（本阶段新增）
   ------------------------------------------------------------
   铁律：
   - 原始 OCR 永不覆盖：所有字段写入都经过 originalFields 快照。
   - 不编造：无法可靠拆/无法可靠转换时留空并进入人工队列。
   - 不自动确认：本文件内任何函数都不得把 confirmed 置为 true。
   - 可撤销：批量清洗与每个人工动作都在 meta 存有 before 快照。
   ============================================================ */

const TB_CLEAN_META_PREFIX = 'cleanbatch:';
const TB_ACTION_META_PREFIX = 'reviewaction:';

/* 确定性例句拆分。与 tools/example-split-plan.py 的 strict_split 完全一致：
 * 按 ' // ' 分段 → 每段首个 CJK 处切分 → 中文侧若仍含 >=3 个英文词则判不可靠。
 * 只有 safe 才返回 patch；任何不可靠情况都不产生写入。 */
function tbStrictExampleSplit(e) {
  const ex = String((e && e.example) || '').trim();
  const segs = ex.split(/\s*\/\/\s*/).map(s => s.trim()).filter(Boolean);
  const ens = [], zhs = [];
  let risky = 0;
  segs.forEach(seg => {
    const i = seg.search(/[\u4e00-\u9fa5]/);
    if (i > 0) {
      const en = seg.slice(0, i).trim();
      const zh = seg.slice(i).trim();
      if (/[A-Za-z]{3,}/.test(en)) {
        ens.push(en);
        zhs.push(zh);
        const latin = zh.match(/[A-Za-z][A-Za-z'’\-]*/g) || [];
        if (latin.length >= 3) risky++;
        return;
      }
    }
    ens.push(seg);
  });
  if (!zhs.length) return { safe: false, reason: 'unsplittable', ens, zhs, risky };
  if (risky) return { safe: false, reason: 'risky', ens, zhs, risky };
  return {
    safe: true, reason: 'safe', ens, zhs, risky: 0,
    patch: {
      example: ens.filter(Boolean).join(' // '),
      exampleTranslation: zhs.filter(Boolean).join(' // ')
    }
  };
}

/* 批量清洗：只接受外部已验证为 safe 的 (id -> patch) 计划。
 * 每条写入前再跑一次确定性规则做二次校验，不一致就跳过并留痕。 */
async function tbCleanBatchApply(book, plan, meta = {}) {
  const batchId = meta.batchId || ('example-split-' + Date.now());
  const rec = {
    id: TB_CLEAN_META_PREFIX + batchId, batchId, bookId: book.id,
    kind: 'example-split', createdAt: Date.now(), createdBy: meta.by || 'script',
    status: 'pending', note: meta.note || '确定性例句拆分，全部待人工确认',
    rule: { separator: ' // ', minEnglishLetters: 3, maxLatinTokensInChineseSide: 2,
      fieldsTouched: ['example', 'exampleTranslation'],
      fieldsForbidden: ['word', 'phonetic', 'pos', 'meaning', 'definition'] },
    items: []
  };
  const entries = await TB.entries(book.id, true);
  // 词条 id 内含 bookId，每次重建都会变；清洗计划用「页码|单词」稳定键匹配
  const byKey = {};
  entries.forEach(e => { byKey[e.pageNo + '|' + e.word] = e; });
  for (const it of (plan || [])) {
    const e = byKey[it.key] || entries.find(x => x.id === it.id);
    if (!e) { rec.items.push({ key: it.key || it.id, ok: false, reason: 'entry-not-found' }); continue; }
    const key = e.pageNo + '|' + e.word;
    const chk = tbStrictExampleSplit(e);
    if (!chk.safe || chk.patch.example !== it.patch.example || chk.patch.exampleTranslation !== it.patch.exampleTranslation) {
      rec.items.push({ key, id: e.id, ok: false, reason: 'split-rule-mismatch', computed: chk });
      continue;
    }
    const before = {};
    TB_FIX_FIELDS.forEach(k => { before[k] = e[k] == null ? '' : e[k]; });
    const hadOriginal = !!e.originalFields;
    if (!hadOriginal) tbSnapshotOriginalFields(e);
    await tbApplyFieldFix(e, it.patch, {
      status: 'pending', source: 'deterministic-split',
      note: '确定性例句拆分，等待人工确认；原始 OCR 保留在 originalFields'
    });
    e.cleanBatchId = batchId;
    e.cleanBatchAt = Date.now();
    e.cleanBefore = before;
    e.confirmed = false;                       // 绝不自动确认
    // 诚实标记：若拆完 example 仍含中文（原书把中文义项与英文例句写在同一段且以中文开头），
    // 说明确定性规则没切干净，必须转人工，不能算「可靠完成」。
    e.splitResidual = tbHasCjk(e.example);
    if (e.splitResidual) {
      e.needsReview = true;
      e.splitResidualNote = '拆分后 example 仍含中文，原文为「中文义项 + 英文例句 + 中文译文」连排，无法安全切开，待人工复核';
    }
    await DB.put('bookentries', e);
    rec.items.push({
      key, id: e.id, word: e.word, pageNo: e.pageNo, ok: true,
      before, after: { ...it.patch }, hadOriginalBefore: hadOriginal,
      originalFieldsPresent: !!e.originalFields,
      meaningUnchanged: before.meaning === e.meaning,
      noOtherExampleMixed: chk.risky === 0,
      splitResidual: !!e.splitResidual,
      status: 'pending'
    });
  }
  rec.applied = rec.items.filter(x => x.ok).length;
  rec.skipped = rec.items.filter(x => !x.ok).length;
  await DB.put('meta', rec);
  return rec;
}

async function tbCleanBatches(bookId) {
  const all = await DB.all('meta');
  return all.filter(x => String(x.id || '').startsWith(TB_CLEAN_META_PREFIX) && (!bookId || x.bookId === bookId));
}

/* 撤销整批清洗：按 before 快照逐字段恢复，并清掉该批次引入的标记。
 * 原始 OCR 快照 originalFields 保留不动，便于追溯。 */
async function tbCleanBatchUndo(batchId) {
  const rec = await DB.get('meta', TB_CLEAN_META_PREFIX + batchId);
  if (!rec) throw new Error('找不到该清洗批次');
  if (rec.status === 'undone') return { ok: true, already: true };
  const entries = await TB.entries(rec.bookId, true);
  let restored = 0;
  for (const it of rec.items || []) {
    if (!it.ok || !it.before) continue;
    const e = entries.find(x => x.id === it.id);
    if (!e) continue;
    TB_FIX_FIELDS.forEach(k => {
      if (Object.prototype.hasOwnProperty.call(it.before, k)) e[k] = it.before[k];
    });
    if (e.correctedFields) {
      delete e.correctedFields.example;
      delete e.correctedFields.exampleTranslation;
      if (!Object.keys(e.correctedFields).length) e.correctedFields = null;
    }
    delete e.cleanBatchId; delete e.cleanBatchAt; delete e.cleanBefore;
    delete e.splitResidual; delete e.splitResidualNote;
    e.fieldFixStatus = e.correctedFields ? 'pending' : '';
    e.confirmed = false;
    e.updatedAt = Date.now();
    await DB.put('bookentries', e);
    restored++;
  }
  rec.status = 'undone';
  rec.undoneAt = Date.now();
  rec.restored = restored;
  await DB.put('meta', rec);
  return { ok: true, restored };
}

/* 人工校对动作：全部记 before 快照，支持单步撤销。
 * action: accept | edit | reocr | link | invalid | skip */
async function tbReviewActionApply(book, entry, action, meta = {}) {
  const ACT = ['accept', 'edit', 'reocr', 'link', 'invalid', 'skip'];
  if (!ACT.includes(action)) throw new Error('未知校对动作：' + action);
  const e = typeof entry === 'string'
    ? (await TB.entries(book.id, true)).find(x => x.id === entry) : entry;
  if (!e) throw new Error('词条不存在');
  const before = {};
  const keys = [...TB_FIX_FIELDS,
    'confirmed', 'needsReview', 'notEntry', 'suspectHeadword', 'reviewAction',
    'fieldFixStatus', 'fieldFixNote', 'fieldFixSource', 'invalidMarked',
    'excludedFromFormalBank', 'needsReOcr', 'skippedAt', 'crossPageReviewedByUser',
    'headwordVerdict', 'exampleTranslation', 'phoneticVariants',
    'originalFields', 'correctedFields',
    /* 五态与人工核对、双轨音标、正式词库归属都必须进快照，撤销才能真的回到操作前 */
    'userVerified', 'verifiedAt', 'verifiedBy', 'masterWordId',
    'splitResidual', 'splitResidualNote', 'residualHandled', 'residualHandledAt',
    'phoneticOriginalBook', 'phoneticOriginalBookSource',
    'phoneticIPA', 'phoneticIPASource', 'phoneticIPAMethod', 'phoneticIPAStatus',
    'phoneticIPAVariants', 'phoneticIPANote',
    /* P1：新状态必须进快照，否则撤销只回滚字段、不回滚状态 */
    'reviewStatus', 'review', 'contentCompleteness', 'issues', 'fieldSources', 'sourceType', 'aiSupplements', 'schemaVersion'];
  keys.forEach(k => {
    const v = e[k];
    before[k] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : (v == null ? null : v);
  });
  const actionId = 'ra-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  const log = {
    id: TB_ACTION_META_PREFIX + actionId, actionId, bookId: book.id,
    entryId: e.id, word: e.word, pageNo: e.pageNo, action,
    before, at: Date.now(), by: meta.by || 'user', undone: false,
    note: meta.note || ''
  };

  /* P1：任何会改变内容的动作都必须让“已核对”失效，重新进入核对。 */
  const p1NeedsRecheck = () => {
    if (e.reviewStatus === 'rejected') return;
    e.reviewStatus = 'in_review';
    e.review = { ...(e.review || {}), verifiedAt: 0, reverifyRequired: true, lastAction: action, lastActionAt: Date.now() };
  };

  if (action === 'accept') {
    p1NeedsRecheck();
    e.reviewAction = 'accepted';
    e.fieldFixStatus = e.fieldFixStatus === 'pending' ? 'accepted' : e.fieldFixStatus;
    e.reviewActionAt = Date.now();
    e.confirmed = false;                    // 接受修正 != 确认入库
  } else if (action === 'edit') {
    const patch = meta.patch || {};
    await tbApplyFieldFix(e, patch, { status: 'edited', source: 'manual', note: meta.note || '人工手动编辑' });
    p1NeedsRecheck();
    /* 被改动的字段回到 unknown，已解决的问题重新打开：旧结论不能沿用 */
    e.contentCompleteness = e.contentCompleteness || {};
    Object.keys(patch).forEach(f => {
      if (TB_FIX_FIELDS.includes(f)) e.contentCompleteness[f] = { state: 'unknown', note: '', evidence: '', by: '', at: 0 };
    });
    (e.issues || []).forEach(i => {
      if (Object.prototype.hasOwnProperty.call(patch, i.field) && i.status !== 'open') {
        i.status = 'open'; i.resolvedAt = 0; i.resolvedBy = ''; i.resolution = '';
      }
    });

    /* 音标双轨：原书标音与规范 IPA 是两条独立轨道，任何一边都不覆盖另一边。
     * 原书标音只有人工对照原图后才能写；IPA 只有用户手工录入才标 manual，仍为 pending。 */
    if (Object.prototype.hasOwnProperty.call(patch, 'phoneticOriginalBook')) {
      const v = String(patch.phoneticOriginalBook == null ? '' : patch.phoneticOriginalBook).trim();
      if (v) {
        e.phoneticOriginalBook = v;
        e.phoneticOriginalBookSource = { by: 'manual-user', at: Date.now(), note: '用户手工录入，需对照原图' };
      } else {
        e.phoneticOriginalBook = '';
        e.phoneticOriginalBookSource = null;
      }
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'phoneticIPA')) {
      const raw = String(patch.phoneticIPA == null ? '' : patch.phoneticIPA).trim();
      const v = tbValidateIPA(raw);
      e.phoneticIPA = v.ok ? v.value : '';
      e.phoneticIPAVariants = v.variants || [];
      e.phoneticIPASource = v.ok ? 'manual' : '';
      e.phoneticIPAMethod = v.ok ? 'user-entered-pending' : 'left-empty-unreliable';
      e.phoneticIPANote = v.ok ? '用户手工录入，未与原书逐字符核对；状态仍为 pending' : '格式不可靠，已留空，未推测';
      e.phoneticIPAStatus = 'pending';
    }

    /* 例句被人工改写后重新判定「拆分残留」：只有 example 里不再有中文才算处理掉。
     * 没清干净就继续 splitResidual=true，绝不因为点过保存就放行。 */
    if (Object.prototype.hasOwnProperty.call(patch, 'example')) {
      e.splitResidual = tbHasCjk(e.example);
      if (!e.splitResidual) {
        e.splitResidualNote = '';
        e.residualHandled = true;
        e.residualHandledAt = Date.now();
      } else if (!e.splitResidualNote) {
        e.splitResidualNote = '人工编辑后 example 仍含中文，需继续拆分';
      }
    }

    e.reviewAction = 'edited';
    e.reviewActionAt = Date.now();
    e.confirmed = false;
  } else if (action === 'reocr') {
    p1NeedsRecheck();
    e.reviewAction = 'reocr';
    e.needsReOcr = true;
    e.reviewActionAt = Date.now();
    e.reviewActionNote = meta.note || '已标记待重新识别；本阶段不新增 OCR 调用';
    e.confirmed = false;
  } else if (action === 'link') {
    if (meta.text) await tbAttachContinuationToEntry(e, meta.text, meta);
    e.reviewAction = 'linked';
    e.reviewActionAt = Date.now();
    e.confirmed = false;
  } else if (action === 'invalid') {
    e.reviewStatus = 'rejected';
    e.review = { ...(e.review || {}), rejectedAt: Date.now(), lastAction: 'invalid', lastActionAt: Date.now() };
    e.reviewAction = 'invalid';
    e.invalidMarked = true;
    e.excludedFromFormalBank = true;
    e.reviewActionAt = Date.now();
    e.reviewActionNote = meta.note || '人工标记无效（原文保留，未删除）';
    e.confirmed = false;
  } else if (action === 'skip') {
    e.reviewAction = 'skipped';
    e.skippedAt = Date.now();
    e.reviewActionNote = meta.note || '暂时跳过，稍后再看';
  }
  e.updatedAt = Date.now();
  await DB.put('bookentries', e);
  log.after = {};
  keys.forEach(k => { log.after[k] = e[k] == null ? null : (typeof e[k] === 'object' ? JSON.parse(JSON.stringify(e[k])) : e[k]); });
  await DB.put('meta', log);
  TB.invalidate(book.id);
  return log;
}

async function tbReviewActions(bookId) {
  const all = await DB.all('meta');
  return all.filter(x => String(x.id || '').startsWith(TB_ACTION_META_PREFIX) && (!bookId || x.bookId === bookId))
    .sort((a, b) => a.at - b.at);
}

async function tbReviewActionUndo(actionId) {
  const log = await DB.get('meta', TB_ACTION_META_PREFIX + actionId);
  if (!log) throw new Error('找不到该操作记录');
  if (log.undone) return { ok: true, already: true };
  const e = (await TB.entries(log.bookId, true)).find(x => x.id === log.entryId);
  if (!e) throw new Error('原词条已不存在，无法撤销');
  /* 「确认入库」撤销：先撤掉正式词库来源，再恢复字段，避免撤销后仍残留在全局词库。
   * 只删本书这一条来源；若该主档还有别的来源或学习记录，removeSource 会保留它。 */
  if (log.action === 'confirm' && e.masterWordId) {
    try { await TB.removeSource(e.masterWordId, e.id); } catch (err) { }
    e.masterWordId = '';
  }
  Object.keys(log.before).forEach(k => { e[k] = log.before[k]; });
  e.updatedAt = Date.now();
  await DB.put('bookentries', e);
  log.undone = true;
  log.undoneAt = Date.now();
  await DB.put('meta', log);
  TB.invalidate(log.bookId);
  return { ok: true, restored: Object.keys(log.before).length };
}

/* ---------------- 音标双轨制 ---------------- */
/* 只做「格式校验」：不转换、不推测发音。模型输出已是 IPA 就原样登记并标来源；
 * 格式不可靠或为空则 phoneticIPA 留空，进入人工补录队列。 */
function tbValidateIPA(s) {
  const v = String(s == null ? '' : s).trim();
  if (!v) return { ok: false, value: '', variants: [], reason: 'empty' };
  const ipaSegs = v.match(/\/[^/]+\//g) || [];
  if (!ipaSegs.length) return { ok: false, value: '', variants: [], reason: 'no-ipa-segment', raw: v };
  // 大写拉丁字母不是 IPA 字符；出现即判不可靠（不自动改写，留空交人工）
  if (/[A-Z]/.test(ipaSegs.join(''))) return { ok: false, value: '', variants: [], reason: 'latin-capital-in-ipa', raw: v };
  // 音标段之外只允许词性缩写；若有其他单词说明字段被污染，判不可靠
  const rest = v.replace(/\/[^/]+\//g, '').replace(/[\s/.,;·()（）\-]/g, '');
  const ok = rest === '' || /^(?:(?:vt|vi|v|n|a|adj|ad|adv|prep|conj|pron|num|art|int)\.?)+$/i.test(rest);
  return ok
    ? { ok: true, value: ipaSegs[0], variants: ipaSegs, reason: 'format-validated' }
    : { ok: false, value: '', variants: [], reason: 'contaminated-phonetic-field', raw: v };
}

/* 初始化/升级双轨字段。
 * bookPhonetic 只接受「来自原书页面图像逐字核对」的值，其余一律留空。
 * ipaSource 必须写明独立来源：agent-page-verification / gemini-ocr / deterministic-split / manual。 */
async function tbInitPhoneticTracks(e, opts = {}) {
  const verified = !!opts.bookVerified;         // 是否真的回看过原书页面
  const bookPh = verified ? String(opts.bookPhonetic || '').trim() : '';
  const ipa = tbValidateIPA(e.phonetic);
  // 原书标音只补空，绝不覆盖已有值（防止自动清洗把原书形态冲掉）
  const existingBook = String(e.phoneticOriginalBook || '').trim();
  e.phoneticOriginalBook = existingBook || bookPh;
  if (verified && !e.phoneticOriginalBookSource) {
    e.phoneticOriginalBookSource = { by: 'agent-page-image-review', crop: opts.crop || '', at: Date.now() };
  }
  e.phoneticIPA = ipa.ok ? ipa.value : '';
  e.phoneticIPAVariants = ipa.variants || [];
  e.phoneticIPASource = ipa.ok
    ? (e.correctedFields && e.correctedFields.phonetic ? 'agent-page-verification' : (opts.ipaSource || 'gemini-ocr'))
    : '';
  e.phoneticIPAMethod = ipa.ok
    ? (ipa.variants.length > 1 ? 'first-variant-of-multi-format-validated-only' : 'format-validated-only-no-transliteration')
    : 'left-empty-unreliable';
  e.phoneticIPANote = ipa.ok
    ? '仅校验格式，未逐字符与原书核对；来源见 phoneticIPASource；未做任何推测转换'
    : '无法可靠取得规范 IPA，留空等待人工补录，未推测发音';
  e.phoneticIPAStatus = 'pending';             // 永不自动确认
  e.phoneticTracksAt = Date.now();
  return e;
}

/* 听写与原书核对优先使用原书标音；缺失时退回 IPA 并明确标记来源。 */
function tbPreferredPhonetic(e) {
  const b = String((e && e.phoneticOriginalBook) || '').trim();
  if (b) return { value: b, source: 'book', label: '原书标音' };
  const i = String((e && e.phoneticIPA) || '').trim();
  if (i) return { value: i, source: 'ipa', label: '规范 IPA（非原书，' + (e.phoneticIPASource || '来源未标') + '）' };
  return { value: '', source: 'none', label: '未录入，需人工补录' };
}

/* 正式候选词库：可疑词头、已判非词条、人工标记无效者不得进入。
 * 已确认（confirmed）由用户在词条校对页单独完成，本函数不改动它。 */
function tbCandidateBankEntries(cache) {
  return (cache && cache.entries ? cache.entries : []).filter(e =>
    !e.notEntry && !e.invalidMarked &&
    !(e.suspectHeadword && e.headwordVerdict !== 'entry'));
}

/* ---------------- 本地跨页筛选（无额外 API 调用） ---------------- */
/* 输入是两页「单页识别」结果，只用本地已有字段判断是否需要图像复核。
 * A：上页自报页尾续接 / 末词条续接标志 / 页底文字明显话没说完
 * D：下页存在续接片段、未分配片段、页首续接标志，或页顶未匹配文字
 * 命中任一即判疑似；未命中的相邻页不调用 Gemini，但保留原图与人工审核入口。 */
function tbLocalCrossPageScreening(prev, cur) {
  const reasons = [];
  const A1 = !!(prev && prev.continuation && prev.continuation.lastEntryContinuesToNextPage);
  const last = (prev && Array.isArray(prev.entries) && prev.entries.length)
    ? prev.entries[prev.entries.length - 1] : {};
  const A2 = !!(last && last.continuesToNextPage);
  const bot = String((prev && prev.pageBottomText) || '').trim();
  const A3 = !!bot && !/[。！？!?；;]\s*$/.test(bot) && !/[A-Za-z]\.\s*$/.test(bot);
  const frags = (cur && Array.isArray(cur.continuationFragments)) ? cur.continuationFragments : [];
  const D1 = frags.length > 0;
  const D2 = !!(cur && cur.continuation && cur.continuation.firstEntryContinuesFromPrevious);
  const top = String((cur && cur.pageTopText) || '').trim();
  const unmatched = (cur && Array.isArray(cur.unmatchedEdgeText)) ? cur.unmatchedEdgeText : [];
  const D3 = (!!top && !/^[A-Za-z][A-Za-z\s'-]{1,30}\s*\//.test(top)) || unmatched.length > 0;
  if (A1) reasons.push('A1:上页 continuation.lastEntryContinuesToNextPage');
  if (A2) reasons.push('A2:上页末词条 continuesToNextPage');
  if (A3) reasons.push('A3:上页 pageBottomText 句未完');
  if (D1) reasons.push('D1:下页存在续接/未分配片段');
  if (D2) reasons.push('D2:下页 firstEntryContinuesFromPrevious');
  if (D3) reasons.push('D3:下页页顶未匹配文字');
  return { suspicious: reasons.length > 0, reasons, signals: { A1, A2, A3, D1, D2, D3 } };
}

/* 边缘复核待确认清单（8 条），供独立列表比较两页原图与上下页词条。 */
function tbEdgePendingList(cache) {
  const out = [];
  const entries = (cache && cache.entries) ? cache.entries : [];
  (cache && cache.pages ? cache.pages : []).forEach(p => {
    const er = p.edgeReview;
    if (!er || !er.parsed || !Array.isArray(er.parsed.continuations)) return;
    const prev = entries.filter(e => e.pageNo === er.prevPageNo).sort((a, b) => (a.order || 0) - (b.order || 0));
    const tail = prev[prev.length - 1] || null;
    er.parsed.continuations.forEach((c, i) => {
      if (c.userConfirmed || c.userKeptFragment) return;
      const sameWord = !!(c.candidatePreviousWord && tail &&
        TB.normalize(c.candidatePreviousWord) === TB.normalize(tail.word));
      const wasApplied = c.relation === 'possible_continuation' && sameWord;
      if (wasApplied) return;      // 已由保守策略挂接，不属于待确认
      out.push({
        id: `edge:${er.prevPageNo}-${er.curPageNo}:${i}`,
        prevPageNo: er.prevPageNo, curPageNo: er.curPageNo, index: i,
        prevTailWord: tail ? tail.word : '',
        column: c.column || '', text: c.text || '',
        candidatePreviousWord: c.candidatePreviousWord || '',
        relation: c.relation || '', evidence: c.evidence || '',
        confidence: c.confidence == null ? null : c.confidence,
        needsReview: !!c.needsReview, model: er.model || '',
        sourcePage: c.sourcePage || er.curPageNo
      });
    });
  });
  return out;
}

/* 恢复（重做）整批清洗：从批次记录的 after 重新写入，不重新猜测、不重新识别。 */
async function tbCleanBatchRedo(batchId) {
  const rec = await DB.get('meta', TB_CLEAN_META_PREFIX + batchId);
  if (!rec) throw new Error('找不到该清洗批次');
  if (rec.status !== 'undone') return { ok: true, already: true };
  const entries = await TB.entries(rec.bookId, true);
  let applied = 0;
  for (const it of rec.items || []) {
    if (!it.ok || !it.after) continue;
    const e = entries.find(x => x.id === it.id);
    if (!e) continue;
    const chk = tbStrictExampleSplit(e);
    if (!chk.safe || chk.patch.example !== it.after.example) continue;  // 数据已变则跳过，绝不硬写
    await tbApplyFieldFix(e, it.after, {
      status: 'pending', source: 'deterministic-split-redo',
      note: '从清洗批次记录恢复，原始 OCR 保留在 originalFields'
    });
    e.cleanBatchId = rec.batchId;
    e.cleanBatchAt = Date.now();
    /* 恢复整批时必须把「拆分残留」的说明一起恢复，
     * 否则撤销→恢复后只剩 splitResidual=true 却没有原因，人工看不懂要处理什么。 */
    e.splitResidual = tbHasCjk(e.example);
    if (e.splitResidual) {
      e.needsReview = true;
      e.splitResidualNote = e.splitResidualNote || '拆分后 example 仍含中文，原文为「中文义项 + 英文例句 + 中文译文」连排，无法安全切开，待人工复核';
    } else {
      e.splitResidualNote = '';
    }
    e.confirmed = false;
    await DB.put('bookentries', e);
    applied++;
  }
  rec.status = 'pending';
  rec.redoneAt = Date.now();
  rec.redoneApplied = applied;
  await DB.put('meta', rec);
  return { ok: true, applied };
}

/* ============================================================
   第一批人工校对：五态状态机 + 正式词库确认
   ------------------------------------------------------------
   五态必须分开，不能把「执行过确定性拆分」当成「用户已确认」：
     ocr      = 只有 OCR 原始候选
     cleaned  = 自动清洗/修正过，仍待人工
     verified = 人工已核对字段，但还没确认入库
     formal   = 用户明确确认，已合并进全局词库
     invalid  = 用户标记无效/非词条（只排除正式词库，不删原文）
   ============================================================ */
const TB_STAGES = [
  ['ocr', 'OCR 候选'],
  ['cleaned', '自动清洗候选'],
  ['verified', '人工已核对'],
  ['formal', '正式词库'],
  ['invalid', '已标记无效']
];

function tbEntryStage(e) {
  if (!e) return 'ocr';
  if (e.invalidMarked || e.excludedFromFormalBank || e.notEntry || e.headwordVerdict === 'not-entry') return 'invalid';
  if (e.confirmed && e.masterWordId) return 'formal';
  if (e.userVerified) return 'verified';
  if (e.cleanBatchId || e.correctedFields || e.needsReOcr) return 'cleaned';
  return 'ocr';
}

function tbStageLabel(stage) {
  const hit = TB_STAGES.find(x => x[0] === stage);
  return hit ? hit[1] : stage;
}

/* 确认入库的前置条件：任一条不满足都不许 confirmed=true。
 * 这是硬闸门——UI 按钮只是入口，真正拦截在这里。 */
/* ---------------- P1 准入规则（数据层唯一判定） ---------------- */
/* 旧字段只在缺新字段时用于推导，推导结果不写库；一旦写入 reviewStatus 就以它为准。 */
function p1DeriveReviewStatus(e) {
  if (!e) return 'not_reviewed';
  if (e.reviewStatus) return e.reviewStatus;
  if (e.invalidMarked || e.excludedFromFormalBank) return 'rejected';
  if (e.userVerified) return 'verified';
  if (e.reviewAction) return 'in_review';
  return 'not_reviewed';
}

function p1FieldState(e, f) {
  const c = e && e.contentCompleteness && e.contentCompleteness[f];
  return c && c.state ? c.state : 'unknown';
}

/* 返回 { ok, reasons:[{code,field,message}] }；只读，不修改任何数据。 */
function p1AdmissionCheck(entry, book) {
  const reasons = [];
  const add = (code, field, message) => reasons.push({ code, field, message });
  const e = entry || {};
  const rs = p1DeriveReviewStatus(e);
  if (rs === 'rejected' || e.invalidMarked || e.excludedFromFormalBank) add('rejected_entry', 'reviewStatus', '已标记为不属于原书');
  if (rs !== 'verified') add('not_verified', 'reviewStatus', '人工尚未核对完成');
  if (!(+e.pageNo > 0)) add('no_traceable_page', 'pageNo', '缺少可追溯页码');
  if (!String(e.word || '').trim()) add('word_empty', 'word', '词头为空');
  if (!String(e.meaning || '').trim()) add('meaning_empty', 'meaning', '中文释义为空（不允许编造后确认）');
  const st = f => p1FieldState(e, f);
  if (st('word') !== 'complete') add('word_not_verified', 'word', '单词拼写未核对');
  if (!['complete', 'not_applicable'].includes(st('phonetic'))) add('phonetic_unhandled', 'phonetic', '音标未核对，或未标记原书无音标');
  if (!['complete', 'not_applicable'].includes(st('pos'))) add('pos_unverified', 'pos', '词性未核对，或未标记原书无词性');
  const mi = st('meaning');
  const accepted = (e.issues || []).some(i => i.field === 'meaning' && i.status === 'accepted');
  if (mi !== 'complete' && !(mi === 'incomplete' && accepted)) add('meaning_incomplete_unaccepted', 'meaning', '释义未核对，或不完整且未被接受');
  if ((e.issues || []).some(i => i.status === 'open' && i.severity === 'blocking')) add('blocking_issue_open', 'issues', '存在未解决的阻断问题');
  if (e.notEntry || e.headwordVerdict === 'not-entry') add('not_entry', 'word', '已判定为非词条');
  if (e.suspectHeadword && e.headwordVerdict !== 'entry') add('suspect_headword', 'word', '可疑词头尚未判定（需先对照原图确认是独立词条）');
  if (e.splitResidual) add('split_residual', 'example', '例句拆分残留未处理（example 仍含中文）');
  if (e.needsReOcr) add('needs_reocr', 'pageNo', '已标记待重新识别');
  return { ok: reasons.length === 0, reasons };
}

/* 兼容旧调用点：返回中文消息数组（UI 直接展示） */
function tbConfirmBlockers(e) {
  if (!e) return ['词条不存在'];
  return p1AdmissionCheck(e).reasons.map(r => r.message);
}

/* 用户逐条确认入库：保留原始 OCR、保留修改记录、保留教材来源/Lesson/页码/原书顺序。
 * 只有真实用户操作才应调用；脚本自测必须在验证后立即撤销。 */
async function tbConfirmEntry(book, entry, meta = {}) {
  /* 必须按 id 重新读取：调用方可能持有编辑前的旧对象，
   * 用旧对象做 before 快照会导致撤销时把字段恢复到过期状态。 */
  const entryId = typeof entry === 'string' ? entry : (entry && entry.id);
  const e = (await TB.entries(book.id, true)).find(x => x.id === entryId);
  if (!e) throw new Error('词条不存在');
  const gate = p1AdmissionCheck(e);
  if (!gate.ok) {
    const err = new Error('不能确认入库：' + gate.reasons.map(r => r.message).join('、'));
    err.code = 'ADMISSION_BLOCKED';
    err.reasons = gate.reasons;
    throw err;
  }
  const actionId = 'cf-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  const before = {
    confirmed: e.confirmed === true, userVerified: e.userVerified === true,
    masterWordId: e.masterWordId || '', reviewAction: e.reviewAction || ''
  };
  e.confirmed = true;
  e.userVerified = true;
  e.verifiedAt = Date.now();
  e.verifiedBy = meta.by || 'user';
  if (!e.masterWordId) await TB.mergeEntryToMaster(e, book);
  else await TB.syncMasterFromEntry(e);
  e.confirmed = true;
  e.userVerified = true;
  e.confirmedAt = Date.now();
  e.confirmedBy = meta.by || 'user';
  e.reviewAction = 'confirmed';
  e.reviewActionAt = Date.now();
  e.updatedAt = Date.now();
  await DB.put('bookentries', e);
  const log = {
    id: TB_ACTION_META_PREFIX + actionId, actionId, bookId: book.id,
    entryId: e.id, word: e.word, pageNo: e.pageNo, action: 'confirm',
    before, after: { confirmed: true, userVerified: true, masterWordId: e.masterWordId },
    at: Date.now(), by: meta.by || 'user', undone: false,
    note: meta.note || '用户逐条确认，进入正式学习词库'
  };
  await DB.put('meta', log);
  TB.invalidate(book.id);
  return { entry: e, log };
}

/* 撤回确认（仍保留所有原始数据与操作痕迹）。 */
async function tbUnconfirmEntry(book, entry, meta = {}) {
  const entryId = typeof entry === 'string' ? entry : (entry && entry.id);
  const e = (await TB.entries(book.id, true)).find(x => x.id === entryId);
  if (!e) throw new Error('词条不存在');
  if (!e.confirmed && !e.masterWordId) return { entry: e, already: true };
  const actionId = 'uc-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  const before = {
    confirmed: e.confirmed === true, userVerified: e.userVerified === true,
    masterWordId: e.masterWordId || '', reviewAction: e.reviewAction || ''
  };
  if (e.masterWordId) await TB.removeSource(e.masterWordId, e.id);
  e.masterWordId = '';
  e.confirmed = false;
  e.userVerified = false;
  e.reviewAction = 'unconfirmed';
  e.reviewActionAt = Date.now();
  e.updatedAt = Date.now();
  await DB.put('bookentries', e);
  const log = {
    id: TB_ACTION_META_PREFIX + actionId, actionId, bookId: book.id,
    entryId: e.id, word: e.word, pageNo: e.pageNo, action: 'unconfirm',
    before, after: { confirmed: false, userVerified: false, masterWordId: '' },
    at: Date.now(), by: meta.by || 'user', undone: false,
    note: meta.note || '用户撤回确认；原始 OCR 与修改记录保留'
  };
  await DB.put('meta', log);
  TB.invalidate(book.id);
  return { entry: e, log };
}

/* ---------------- 批量导入（显式绕过逐条核对） ---------------- */
/* 用户明确要求“先把词库导进去”时使用：
 * - 只做 mergeEntryToMaster + confirmed=true；
 * - reviewStatus 保持 not_reviewed，绝不伪装成 verified；
 * - 写批次日志，可按 batchId 整批回滚。
 * 这不是默认路径，调用方必须显式说明。 */
async function p1BulkImport(book, entries, meta = {}) {
  const batchId = 'bulk-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5);
  const log = { id: 'bulkimport:' + batchId, batchId, bookId: book.id, at: Date.now(), by: meta.by || 'user', note: meta.note || '批量导入（未核对）', total: entries.length, done: 0, failed: 0, ids: [], undone: false };
  for (const e of entries) {
    if (!e || !e.id) { log.failed++; continue; }
    if (e.confirmed) { log.ids.push({ id: e.id, skipped: true }); continue; }
    try {
      await TB.mergeEntryToMaster(e, book);
      e.confirmed = true;
      e.bulkImport = true;
      e.bulkImportAt = Date.now();
      e.bulkImportBatch = batchId;
      e.reviewStatus = e.reviewStatus || 'not_reviewed';
      if (!e.needsReview) e.needsReview = Array.isArray(e.issues) && e.issues.some(i => i.status === 'open');
      e.updatedAt = Date.now();
      await DB.put('bookentries', e);
      log.ids.push({ id: e.id, word: e.word, pageNo: e.pageNo, masterWordId: e.masterWordId || '' });
      log.done++;
      /* 每 200 条落一次批次日志：中途失败也能按已写部分回滚 */
      if (log.done % 200 === 0) await DB.put('meta', log);
    } catch (err) { log.failed++; log.ids.push({ id: e.id, word: e.word, error: err.message }); }
  }
  await DB.put('meta', log);
  TB.invalidate(book.id);
  return log;
}

async function p1BulkImportUndo(batchId) {
  const log = await DB.get('meta', 'bulkimport:' + batchId);
  if (!log) throw new Error('找不到该批次');
  if (log.undone) return { ok: true, already: true };
  let restored = 0;
  for (const rec of log.ids) {
    if (!rec || rec.skipped || rec.error) continue;
    const e = (await TB.entries(log.bookId, true)).find(x => x.id === rec.id);
    if (!e) continue;
    if (e.masterWordId) { try { await TB.removeSource(e.masterWordId, e.id); } catch (err) { } }
    e.confirmed = false; e.masterWordId = '';
    delete e.bulkImport; delete e.bulkImportAt; delete e.bulkImportBatch;
    e.updatedAt = Date.now();
    await DB.put('bookentries', e);
    restored++;
  }
  log.undone = true; log.undoneAt = Date.now(); log.restored = restored;
  await DB.put('meta', log);
  TB.invalidate(log.bookId);
  return { ok: true, restored };
}

/* ---------------- 全量逐条核对（assisted review） ----------------
 * 这不是“用户点过确认”，而是「规则 + 原页文本比对」的逐条核对：
 *   - 通过：reviewStatus=verified、verifiedBy='assisted_review'，userVerified 保持原值；
 *   - 不通过：reviewStatus=in_review，写入 issues[]，绝不冒充已核对。
 * 任何调用都不能把 verifiedBy 写成 'user'，UI 也必须能区分人工与自动。 */
const P1_REVIEW_RULES = 'assisted-review/1.0';
const P1_POS_TOKENS = ['n.', 'v.', 'vt.', 'vi.', 'a.', 'ad.', 'adv.', 'adj.', 'prep.', 'pron.', 'conj.', 'int.', 'num.', 'art.', 'aux.', 'pl.', 'abbr.', 'phr.'];

function p1NormText(s) {
  return String(s || '').toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
}

/* 原页索引：认知词表页把结构化 JSON 放在 text 里，普通页在 ocrRawFull/ocrText，
 * 三类都拼进来，避免“整页读不到词”的假阴性。 */
function p1ReviewPageIndex(pages) {
  const idx = new Map();
  for (const p of pages || []) {
    const raw = [p.ocrRawFull, p.ocrRaw, p.ocrText, p.text].filter(Boolean).join('\n');
    const lower = p1NormText(raw);
    idx.set(p.pageNo, {
      len: raw.length,
      lower,
      tokens: new Set(lower.replace(/[^a-z'\-]+/g, ' ').split(/\s+/).filter(Boolean)),
      letters: lower.replace(/[^a-z]/g, '')
    });
  }
  return idx;
}

/* 词头可能带可选字母 hono(u)r、变体 emphasize/-ise、连字符与空格。 */
function p1HeadwordVariants(w) {
  const raw = p1NormText(w); const out = new Set();
  const push = s => { s = String(s || '').trim(); if (s) out.add(s); };
  push(raw);
  const m = raw.match(/^([a-z'\- ]*)\(([a-z'\- ]+)\)([a-z'\- ]*)$/);
  if (m) { push(m[1] + m[2] + m[3]); push(m[1] + m[3]); }
  if (raw.includes('/')) {
    const parts = raw.split('/').map(x => x.trim()).filter(Boolean);
    const base = parts[0].replace(/[-\s]+$/, '');
    for (const x of parts) {
      if (x.startsWith('-')) { const body = x.slice(1); push(base.slice(0, Math.max(0, base.length - body.length)) + body); }
      else push(x);
    }
  }
  push(raw.replace(/-/g, ' '));
  push(raw.replace(/-/g, ''));
  return [...out];
}

function p1HeadwordOnPage(word, ix) {
  if (!ix || !ix.len) return 'no_page_text';
  const vs = p1HeadwordVariants(word);
  for (const v of vs) if (ix.tokens.has(v)) return 'exact_token';
  for (const v of vs) if (v.length >= 3 && ix.lower.includes(v)) return 'exact_sub';
  for (const v of vs) { const L = v.replace(/[^a-z]/g, ''); if (L.length >= 4 && ix.letters.includes(L)) return 'letters_sub'; }
  return 'missing';
}

function p1CheckPhonetic(e) {
  const ph = String(e.phonetic || '').trim();
  const na = p1FieldState(e, 'phonetic') === 'not_applicable';
  if (!ph) {
    if (na) return { ok: true, state: 'not_applicable', warn: '' };
    return { ok: false, code: 'phonetic_empty', field: 'phonetic', message: '音标为空，且未标记“原书无音标”' };
  }
  if (/[\u4e00-\u9fa5]/.test(ph)) return { ok: false, code: 'phonetic_cjk', field: 'phonetic', message: '音标里混入中文' };
  const body = ph.replace(/[\/\[\]]/g, ' ').trim();
  if (/\d/.test(body)) return { ok: false, code: 'phonetic_digit', field: 'phonetic', message: '音标含数字（OCR 把 ɜ/ə 识别成 3/9）' };
  if (/[?〆«€]/.test(body)) return { ok: false, code: 'phonetic_garbled', field: 'phonetic', message: '音标含乱码字符' };
  if (!/[aeiouɑɒæɛəɜɪʊʌɔɐɞɘɵœøɚɝ]/i.test(body)) return { ok: false, code: 'phonetic_no_vowel', field: 'phonetic', message: '音标没有元音，疑似识别残缺' };
  const warn = /[\/\[]/.test(ph) ? '' : '音标缺斜杠，按原书写法保留';
  return { ok: true, state: 'complete', warn };
}

function p1CheckPos(e) {
  const pos = String(e.pos || '').trim();
  const na = p1FieldState(e, 'pos') === 'not_applicable';
  if (!pos) {
    if (na) return { ok: true, state: 'not_applicable' };
    return { ok: false, code: 'pos_empty', field: 'pos', message: '词性为空，且未标记“原书无词性”' };
  }
  if (/[\u4e00-\u9fa5]/.test(pos)) return { ok: false, code: 'pos_cjk', field: 'pos', message: '词性里混入中文' };
  const bad = pos.split('/').map(x => x.trim()).filter(Boolean).filter(x => !P1_POS_TOKENS.includes(x));
  if (bad.length) return { ok: false, code: 'pos_unknown', field: 'pos', message: `词性含无法识别的写法：${bad.join('、')}` };
  return { ok: true, state: 'complete' };
}

function p1CheckMeaning(e) {
  const m = String(e.meaning || '').trim();
  if (!m) return { ok: false, code: 'meaning_empty', field: 'meaning', message: '释义为空' };
  if (!/[\u4e00-\u9fa5]/.test(m)) return { ok: false, code: 'meaning_no_cjk', field: 'meaning', message: '释义没有中文' };
  if (/[A-Za-z]{2,}(?:[^A-Za-z\u4e00-\u9fa5]{1,6}[A-Za-z]{2,}){2,}/.test(m)) {
    return { ok: false, code: 'meaning_english_residue', field: 'meaning', message: '释义里混入整句英文（应为纯中文义项）' };
  }
  if (/^(待补|待定|TODO|xxx)/i.test(m)) return { ok: false, code: 'meaning_placeholder', field: 'meaning', message: '释义仍是占位符' };
  return { ok: true, state: 'complete' };
}

function p1CheckWord(e) {
  const w = String(e.word || '').trim();
  if (!w) return { ok: false, code: 'word_empty', field: 'word', message: '词头为空' };
  if (/^[,.;:!?]|[,.;:!?]$/.test(w)) return { ok: false, code: 'word_punct', field: 'word', message: '词头首尾带标点' };
  if (/[^\w\s\-'’()./&]/.test(w)) return { ok: false, code: 'word_illegal_char', field: 'word', message: '词头含不合法的字符' };
  if (w.length < 2) return { ok: false, code: 'word_too_short', field: 'word', message: '词头只有 1 个字符，疑似残留' };
  return { ok: true, state: 'complete' };
}

/* 义项数量：used 判断“释义是不是被截断在第一组词性”
 * 只在编号确实成组时计数，避免把例句里的数字当成义项。 */
function p1SenseCount(s) {
  const t = String(s || '');
  const circ = (t.match(/[①②③④⑤⑥⑦⑧⑨⑩]/g) || []).length;
  const num = (t.match(/(?:^|[\s;；])(\d{1,2})[.、)]\s*/g) || []).length;
  return Math.max(circ, num);
}

/* 只读评估：返回 { ok, reasons, warnings, tier } */
function p1ReviewEvaluate(e, pageIndex) {
  const reasons = []; const warnings = [];
  const push = (r) => reasons.push(r);
  const w = p1CheckWord(e); if (!w.ok) push(w);
  const ph = p1CheckPhonetic(e); if (!ph.ok) push(ph); else if (ph.warn) warnings.push({ code: 'phonetic_no_slash', field: 'phonetic', message: ph.warn });
  const po = p1CheckPos(e); if (!po.ok) push(po);
  const me = p1CheckMeaning(e); if (!me.ok) push(me);
  /* 定义/例句里已经出现 ②③，释义却只有 ①：抽取时把后面的词性块截掉了。
   * 这是内容缺失，不能因为“格式正确”就放行。 */
  const dm = p1SenseCount(e.definition), em = p1SenseCount(e.example), mm = p1SenseCount(e.meaning);
  if (mm > 0 && (dm > mm || em > mm)) warnings.push({ code: 'senses_suspect', field: 'meaning', message: `释义 ${mm} 个义项，定义/例句有 ${Math.max(dm, em)} 个，建议对原图确认` });
  if (!(+e.pageNo > 0)) push({ code: 'no_page', field: 'pageNo', message: '缺少可追溯页码' });
  if (e.invalidMarked || e.excludedFromFormalBank || e.notEntry || e.headwordVerdict === 'not-entry') push({ code: 'rejected_entry', field: 'reviewStatus', message: '已标记为不属于原书' });
  if (e.splitResidual) push({ code: 'split_residual', field: 'example', message: '例句拆分残留（example 仍含中文）' });
  if (e.needsReOcr) push({ code: 'needs_reocr', field: 'pageNo', message: '已标记待重新识别' });
  if (e.suspectHeadword && e.headwordVerdict !== 'entry') push({ code: 'suspect_headword', field: 'word', message: '可疑词头尚未判定' });
  const tier = p1HeadwordOnPage(e.word, pageIndex.get(e.pageNo));
  if (tier === 'no_page_text') push({ code: 'page_no_text', field: 'pageNo', message: '该页没有可对照的原文' });
  else if (tier === 'missing') push({ code: 'word_not_on_page', field: 'word', message: `词头在本页原文中找不到（P${e.pageNo}）` });
  else if (tier === 'letters_sub') warnings.push({ code: 'word_letters_match', field: 'word', message: '词头只做到字母级命中，标点/连字符可能有差异' });
  if (!String(e.example || '').trim()) warnings.push({ code: 'example_missing', field: 'example', message: '原书未给例句' });
  if (/【同\s*[^】]+】/.test(String(e.meaning || ''))) warnings.push({ code: 'meaning_syn_mark', field: 'meaning', message: '释义带【同 X】标注，按原书保留' });
  return { ok: reasons.length === 0, reasons, warnings, tier };
}

/* 批量执行：dryRun=true 只返回逐条结果，不写库。
 * 返回 { batchId, total, pass, hold, byReason, rows } */
async function p1AssistedReview(book, opts = {}) {
  const dryRun = opts.dryRun === true;
  const detail = opts.detail !== false;
  const by = opts.by || 'assisted_review';
  if (by === 'user') throw new Error('自动核对不允许写 verifiedBy=user');
  const pages = await TB.pages(book.id, true);
  const entries = (await TB.entries(book.id, true)).slice();
  const pageIndex = p1ReviewPageIndex(pages);
  const now = Date.now();
  const batchId = 'ar-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 5);
  const rows = []; const changed = []; const chunks = [];
  const byReason = {}; const byCodeSamples = {};
  let pass = 0, hold = 0, skipped = 0, undoSeq = 0;

  for (const e of entries) {
    if (opts.ids && !opts.ids.includes(e.id)) continue;
    /* 人工已核对的不动：不能把 user 的成果降级成自动 */
    if (e.reviewStatus === 'verified' && e.verifiedBy === 'user') { skipped++; continue; }
    const r = p1ReviewEvaluate(e, pageIndex);
    const tags = r.reasons.map(x => x.code);
    if (r.ok) pass++; else {
      hold++;
      tags.forEach(c => { byReason[c] = (byReason[c] || 0) + 1; (byCodeSamples[c] = byCodeSamples[c] || []).length < 8 && byCodeSamples[c].push(`${e.word}(P${e.pageNo})`); });
    }
    if (detail) rows.push({ id: e.id, word: e.word, pageNo: e.pageNo, ok: r.ok, tier: r.tier, reasons: tags, warnings: r.warnings.map(x => x.code) });
    if (dryRun) continue;

    const before = {
      confirmed: e.confirmed === true, userVerified: e.userVerified === true,
      reviewStatus: e.reviewStatus || null, verifiedBy: e.verifiedBy || '', verifiedAt: e.verifiedAt || null,
      checkedBy: e.checkedBy || '', checkedAt: e.checkedAt || null,
      reviewAction: e.reviewAction || '', reviewActionAt: e.reviewActionAt || null,
      schemaVersion: e.schemaVersion || null, needsReview: e.needsReview === true,
      review: e.review ? JSON.parse(JSON.stringify(e.review)) : null,
      contentCompleteness: e.contentCompleteness ? JSON.parse(JSON.stringify(e.contentCompleteness)) : null,
      issues: e.issues ? JSON.parse(JSON.stringify(e.issues)) : null
    };
    const cc = { ...(e.contentCompleteness || {}) };
    const ev = `原页 P${e.pageNo} 命中（${r.tier}）`;
    cc.word = { state: 'complete', by, at: now, evidence: ev };
    cc.phonetic = { state: String(e.phonetic || '').trim() ? 'complete' : 'not_applicable', by, at: now, evidence: String(e.phonetic || '').trim() ? 'IPA 格式校验通过' : '原书未标音，按派生词/短语处理' };
    cc.pos = { state: String(e.pos || '').trim() ? 'complete' : 'not_applicable', by, at: now, evidence: String(e.pos || '').trim() ? '词性写法在允许集合内' : '短语无词性，按原书处理' };
    cc.meaning = { state: 'complete', by, at: now, evidence: '中文义项，无整句英文残留' };
    e.contentCompleteness = cc;
    e.schemaVersion = 2;

    if (r.ok) {
      /* 只写 auto_checked：规则核对 ≠ 人眼逐条核对，不能占用 verified */
      e.reviewStatus = 'auto_checked';
      e.checkedBy = by; e.checkedAt = now;
      e.reviewAction = 'auto_checked'; e.reviewActionAt = now;
      e.review = {
        ...(e.review || {}), mode: 'assisted', rules: P1_REVIEW_RULES, lastAction: 'assisted_review', lastActionAt: now,
        checkedAt: now, checkedBy: by, reverifyRequired: false,
        evidence: { pageNo: e.pageNo, tier: r.tier, checkedFields: ['word', 'phonetic', 'pos', 'meaning'] },
        warnings: r.warnings,
        limit: '核对字段完整性与页码可追溯性；未逐条比对原图义项数量'
      };
      e.needsReview = false;
    } else {
      e.reviewStatus = 'in_review';
      e.review = {
        ...(e.review || {}), mode: 'assisted', rules: P1_REVIEW_RULES, lastAction: 'assisted_review_hold', lastActionAt: now,
        reverifyRequired: true, blockedReasons: r.reasons.map(x => x.code),
        evidence: { pageNo: e.pageNo, tier: r.tier }
      };
      e.issues = Array.isArray(e.issues) ? e.issues.slice() : [];
      for (const reason of r.reasons) {
        const dup = e.issues.some(i => i.code === reason.code && i.field === reason.field && i.status === 'open');
        if (dup) continue;
        e.issues.push({
          id: 'is-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
          code: reason.code, field: reason.field, message: reason.message,
          severity: 'blocking', status: 'open', source: 'assisted_review', at: now, by
        });
      }
      e.needsReview = true;
    }
    e.updatedAt = now;
    changed.push(e);

    /* 撤销快照：只存改动前的状态，按 400 条分片，避免单条 meta 过大 */
    const undoRec = { id: e.id, before };
    const ci = Math.floor(undoSeq / 400);
    (chunks[ci] = chunks[ci] || []).push(undoRec);
    undoSeq++;

    if (changed.length >= 200) { await TB.saveEntries(changed.splice(0)); await new Promise(r => setTimeout(r, 0)); }
  }
  if (!dryRun) {
    if (changed.length) await TB.saveEntries(changed);
    for (let i = 0; i < chunks.length; i++) {
      await DB.put('meta', { id: `assistedreview:${batchId}:c${i}`, batchId, part: i, at: now, by, rows: chunks[i] });
    }
    const summary = { id: `assistedreview:${batchId}`, batchId, bookId: book.id, at: now, by, rules: P1_REVIEW_RULES, total: pass + hold, pass, hold, skipped, chunks: chunks.length, byReason, undone: false };
    await DB.put('meta', summary);
    TB.invalidate(book.id);
    return { ...summary, byCodeSamples };
  }
  return { batchId, dryRun: true, total: pass + hold + skipped, pass, hold, skipped, byReason, byCodeSamples, rows };
}

async function p1AssistedReviewUndo(batchId) {
  const sum = await DB.get('meta', 'assistedreview:' + batchId);
  if (!sum) throw new Error('找不到该核对批次');
  if (sum.undone) return { ok: true, already: true };
  const FIELDS = ['confirmed', 'userVerified', 'reviewStatus', 'verifiedBy', 'verifiedAt', 'checkedBy', 'checkedAt', 'reviewAction', 'reviewActionAt', 'schemaVersion', 'needsReview', 'review', 'contentCompleteness', 'issues'];
  let restored = 0;
  for (let i = 0; i < (sum.chunks || 0); i++) {
    const chunk = await DB.get('meta', `assistedreview:${batchId}:c${i}`);
    if (!chunk) continue;
    const list = [];
    for (const rec of chunk.rows) {
      const e = (await TB.entries(sum.bookId, true)).find(x => x.id === rec.id);
      if (!e) continue;
      for (const f of FIELDS) {
        if (rec.before[f] === null || rec.before[f] === undefined) delete e[f];
        else e[f] = JSON.parse(JSON.stringify(rec.before[f]));
      }
      e.updatedAt = Date.now();
      list.push(e);
      restored++;
    }
    if (list.length) await TB.saveEntries(list);
  }
  sum.undone = true; sum.undoneAt = Date.now(); sum.restored = restored;
  await DB.put('meta', sum);
  TB.invalidate(sum.bookId);
  return { ok: true, restored };
}

/* ---------------- 按页原图核对（page vision verify） ----------------
 * 与自动核对分开：这一条要求“该页所有词条已对照原图确认”，
 * 所以写 verified，但 verifiedBy='assisted_vision'，不冒充用户本人。 */
async function p1PageVerify(book, pageNo, opts = {}) {
  const by = opts.by || 'assisted_vision';
  if (by === 'user') throw new Error('按页核对不允许写 verifiedBy=user');
  const pn = +pageNo;
  const es = (await TB.entries(book.id, true)).filter(e => e.pageNo === pn);
  if (!es.length) throw new Error('该页没有词条');
  const skip = new Set(opts.skip || []);
  const now = Date.now();
  const before = []; const changed = [];
  for (const e of es) {
    if (e.verifiedBy === 'user') continue;      // 用户本人核对过的不动
    if (skip.has(e.id) || skip.has(e.word)) continue;
    if (!String(e.word || '').trim() || !String(e.meaning || '').trim()) continue;
    before.push({
      id: e.id, reviewStatus: e.reviewStatus || null, verifiedBy: e.verifiedBy || '', verifiedAt: e.verifiedAt || null,
      reviewAction: e.reviewAction || '', review: e.review ? JSON.parse(JSON.stringify(e.review)) : null,
      contentCompleteness: e.contentCompleteness ? JSON.parse(JSON.stringify(e.contentCompleteness)) : null
    });
    e.reviewStatus = 'verified';
    e.verifiedBy = by;
    e.verifiedAt = now;
    e.reviewAction = 'verified'; e.reviewActionAt = now;
    e.review = {
      ...(e.review || {}), mode: 'page_vision', lastAction: 'page_verify', lastActionAt: now,
      pageVerifiedAt: now, pageVerifiedBy: by, reverifyRequired: false,
      evidence: { pageNo: pn, image: `audit/review/p${String(pn).padStart(3, '0')}.jpg` }
    };
    e.contentCompleteness = { ...(e.contentCompleteness || {}) };
    const ev = `原图 P${pn} 逐条对照`;
    ['word', 'phonetic', 'pos', 'meaning'].forEach(f => {
      const has = String(e[f] || '').trim();
      e.contentCompleteness[f] = {
        state: has ? 'complete' : (f === 'phonetic' || f === 'pos' ? 'not_applicable' : 'incomplete'),
        by, at: now, evidence: ev
      };
    });
    e.schemaVersion = 2;
    e.updatedAt = now;
    changed.push(e);
  }
  if (changed.length) await TB.saveEntries(changed);
  await DB.put('meta', { id: `pageverify:${pn}:${now.toString(36)}`, bookId: book.id, pageNo: pn, at: now, by, rows: before });
  TB.invalidate(book.id);
  return { pageNo: pn, verified: changed.length, skipped: es.length - changed.length, at: now };
}

async function p1PageVerifyUndo(bookId, pageNo) {
  const all = await DB.all('meta');
  const rec = (all || []).filter(x => x.id && String(x.id) === `pageverify:${+pageNo}` || (x.id && String(x.id).startsWith('pageverify:' + +pageNo + ':'))).sort((a, b) => b.at - a.at)[0];
  if (!rec) throw new Error('找不到该页的核对记录');
  let restored = 0;
  for (const r of rec.rows) {
    const e = (await TB.entries(bookId, true)).find(x => x.id === r.id);
    if (!e) continue;
    for (const f of ['reviewStatus', 'verifiedBy', 'verifiedAt', 'reviewAction', 'review', 'contentCompleteness']) {
      if (r[f] === null || r[f] === undefined) delete e[f]; else e[f] = JSON.parse(JSON.stringify(r[f]));
    }
    e.updatedAt = Date.now();
    await DB.put('bookentries', e);
    restored++;
  }
  TB.invalidate(bookId);
  return { ok: true, pageNo: +pageNo, restored };
}

/* 标记「人工已核对」，但明确不进入正式词库。
 * 用于用户看过原图/字段后认可内容、却还不准备入库的情况。 */
async function tbMarkEntryVerified(book, entry, meta = {}) {
  const entryId = typeof entry === 'string' ? entry : (entry && entry.id);
  const e = (await TB.entries(book.id, true)).find(x => x.id === entryId);
  if (!e) throw new Error('词条不存在');
  if (e.invalidMarked || e.notEntry) throw new Error('已标记无效/非词条，不能标记为已核对');
  const actionId = 'vf-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  const before = {
    confirmed: e.confirmed === true, userVerified: e.userVerified === true,
    verifiedAt: e.verifiedAt || null, verifiedBy: e.verifiedBy || '', reviewAction: e.reviewAction || '',
    reviewStatus: e.reviewStatus || null, review: e.review ? JSON.parse(JSON.stringify(e.review)) : null,
    contentCompleteness: e.contentCompleteness ? JSON.parse(JSON.stringify(e.contentCompleteness)) : null
  };
  e.userVerified = true;
  e.verifiedAt = Date.now();
  e.verifiedBy = meta.by || 'user';
  e.confirmed = false;              // 核对 != 入库
  e.reviewAction = 'verified';
  e.reviewActionAt = Date.now();
  /* P1：核对状态与字段完整性落到数据层。
     “标记已核对”是用户的显式断言：有内容的四个核心字段视为已核对；
     缺内容的字段标 incomplete，交由准入阻断，不能因为点过核对就放行。 */
  e.schemaVersion = 2;
  e.reviewStatus = 'verified';
  e.review = { ...(e.review || {}), verifiedAt: Date.now(), verifiedBy: meta.by || 'user', lastAction: 'verify', lastActionAt: Date.now(), reverifyRequired: false };
  e.contentCompleteness = { ...(e.contentCompleteness || {}) };
  const nowV = Date.now();
  [['word', 'complete'], ['phonetic', e.phonetic ? 'complete' : 'incomplete'],
   ['pos', e.pos ? 'complete' : 'incomplete'], ['meaning', e.meaning ? 'complete' : 'incomplete']].forEach(([f, st]) => {
    const cur = e.contentCompleteness[f];
    if (!cur || !cur.state || cur.state === 'unknown') {
      e.contentCompleteness[f] = { state: st, by: 'user', at: nowV, evidence: '点按“标记已核对”时确认' };
    }
  });
  e.updatedAt = Date.now();
  await DB.put('bookentries', e);
  const log = {
    id: TB_ACTION_META_PREFIX + actionId, actionId, bookId: book.id,
    entryId: e.id, word: e.word, pageNo: e.pageNo, action: 'verify',
    before, after: { confirmed: false, userVerified: true, reviewAction: 'verified' },
    at: Date.now(), by: meta.by || 'user', undone: false,
    note: meta.note || '用户标记已核对，但未进入正式词库'
  };
  await DB.put('meta', log);
  TB.invalidate(book.id);
  return { entry: e, log };
}

/* ---------------- 校对任务总览 ---------------- */
/* 口径写死在这里，UI 与报告都读同一份，避免两处数字对不上。 */
function tbProofreadStats(book, cache) {
  const entries = ((cache && cache.entries) || []).slice();
  const pages = (cache && cache.pages) || [];
  const stageCount = { ocr: 0, cleaned: 0, verified: 0, formal: 0, invalid: 0 };
  entries.forEach(e => { stageCount[tbEntryStage(e)]++; });
  const live = entries.filter(e => tbEntryStage(e) !== 'invalid');
  const notVerified = live.filter(e => !e.userVerified);
  const pendingReview = live.filter(e => !['verified', 'auto_checked'].includes(p1DeriveReviewStatus(e)));
  const haveExample = notVerified.filter(e => String(e.example || '').trim());
  const haveTranslation = notVerified.filter(e => String(e.exampleTranslation || '').trim());
  /* 只看当前音标字段是否为空：phoneticOriginalBook/phoneticIPA 是旧双轨字段，早已不写 */
  const phonNeed = live.filter(e => !String(e.phonetic || '').trim() && p1FieldState(e, 'phonetic') !== 'not_applicable');
  const posMissing = live.filter(e => !String(e.pos || '').trim());
  const edgePending = tbEdgePendingList(cache || {});
  let unassigned = 0;
  pages.forEach(p => { unassigned += (p.continuationFragments || []).filter(f => f.unassigned && !f.reviewAction).length; });
  const suspects = live.filter(e => e.suspectHeadword && e.headwordVerdict !== 'entry' && e.headwordVerdict !== 'not-entry');
  const split = { safe: 0, residual: 0, risky: 0, unsplittable: 0 };
  live.forEach(e => {
    const c = tbSplitClass(e);
    if (c === 'safe-split') split.safe++;
    else if (c === 'split-residual') split.residual++;
    else if (c === 'risky-52') split.risky++;
    else if (c === 'unsplittable-20') split.unsplittable++;
  });
  return {
    total: entries.length,
    stageCount,
    pendingWord: pendingReview.length,
    autoChecked: live.filter(e => p1DeriveReviewStatus(e) === 'auto_checked').length,
    humanVerified: live.filter(e => e.userVerified).length,
    pageVerified: live.filter(e => e.verifiedBy === 'assisted_vision').length,
    pendingExample: haveExample.length,
    pendingTranslation: haveTranslation.length,
    pendingPhonetic: phonNeed.length,
    pendingPos: posMissing.length,
    crossPagePending: edgePending.length,
    unassignedFragments: unassigned,
    suspectHeadwords: suspects.length,
    split,
    confirmed: stageCount.formal,
    userVerified: stageCount.verified + stageCount.formal,
    ipaUnverified: live.filter(e => e.phoneticIPAStatus === 'pending').length,
    bookOriginalRecorded: live.filter(e => String(e.phoneticOriginalBook || '').trim()).length,
    ipaEmpty: live.filter(e => !String(e.phoneticIPA || '').trim()).length
  };
}

/* 拆分四分类：先看清洗批次标记，再对未清洗的条目跑确定性规则。
 * 62 条已清洗条目不能被重新跑规则误判为「无法拆分」。 */
function tbSplitClass(e) {
  if (!e) return 'none';
  if (e.splitResidual) return 'split-residual';
  if (e.cleanBatchId) return 'safe-split';
  /* 只有「example 同时含中文与英文」才属于 134 条混排范围。
   * 否则纯英文例句（本来就没有译文）会被误算进「20 条无法拆分」，把队列数字撑大。 */
  const ex = String(e.example || '');
  if (!(ex && tbHasCjk(ex) && /[A-Za-z]{3,}/.test(ex))) return 'none';
  const s = tbStrictExampleSplit(e);
  if (s.safe) return 'safe-not-applied';
  return s.reason === 'risky' ? 'risky-52' : 'unsplittable-20';
}

function tbSafeSplitEntries(entries) { return (entries || []).filter(e => tbSplitClass(e) === 'safe-split'); }
function tbResidualEntries(entries) { return (entries || []).filter(e => tbSplitClass(e) === 'split-residual'); }
function tbRiskyEntries(entries) { return (entries || []).filter(e => tbSplitClass(e) === 'risky-52'); }
function tbUnsplittableEntries(entries) { return (entries || []).filter(e => tbSplitClass(e) === 'unsplittable-20'); }

/* 分句建议：只产出「候选」，不落库、不标记已确认。
 * AI 通道未配置时明确降级为本地规则，绝不假装是模型结果。 */
function tbSplitSuggestion(e, opts = {}) {
  const ex = String((e && e.example) || '').trim();
  const segs = ex.split(/\s*\/\/\s*/).map(s => s.trim()).filter(Boolean);
  const pairs = segs.map((seg, i) => {
    const cut = seg.search(/[\u4e00-\u9fa5]/);
    if (cut > 0) {
      const en = seg.slice(0, cut).trim();
      const zh = seg.slice(cut).trim();
      const latin = (zh.match(/[A-Za-z][A-Za-z'’\-]*/g) || []).length;
      return {
        i, en, zh, uncertain: !/[A-Za-z]{3,}/.test(en) || latin >= 3,
        note: latin >= 3 ? '中文侧仍含多个英文词，可能夹带下一条例句' : ''
      };
    }
    return { i, en: seg, zh: '', uncertain: true, note: '该段没有中文译文，可能不是「例句 + 译文」结构' };
  });
  const canApply = pairs.length > 0 && pairs.every(p => p.en && p.zh && !p.uncertain);
  return {
    source: opts.ai ? 'gemini-text-candidate' : 'local-rule',
    label: opts.ai ? 'AI 候选（未逐条核对）' : '本地规则候选（未验证）',
    verified: false, pairs, canApply,
    note: canApply
      ? '规则能切成一一对应，但仍需你逐条核对后才能采用'
      : '存在不确定分段，系统不会自动写入；请对照原书人工处理'
  };
}

/* 正式词库/候选池筛选：按 Lesson、确认状态过滤。 */
function tbFilterByStage(entries, stage) {
  if (!stage || stage === 'all') return (entries || []).slice();
  return (entries || []).filter(e => tbEntryStage(e) === stage);
}
