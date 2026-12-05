/* ============================================================
   教材数字化：数据模型、TOC、统计、全局词库合并
   ============================================================ */

const TB_CACHE = {};
const TB_RUNTIME = { jobId: null, paused: false, cancelled: false, busy: false, lastMessage: '' };

const TB = {
  normalize(word) {
    return String(word || '').trim().toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ');
  },
  books() {
    return STATE.textbooks.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  },
  getBook(id) { return STATE.textbooks.find(b => b.id === id); },
  async saveBook(book) {
    book.updatedAt = Date.now();
    const i = STATE.textbooks.findIndex(b => b.id === book.id);
    if (i >= 0) STATE.textbooks[i] = book; else STATE.textbooks.push(book);
    await DB.put('textbooks', book);
    return book;
  },
  newId(prefix = 'tb') { return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`; },
  async createBook(fields = {}) {
    const book = {
      id: this.newId('book'), title: fields.title || '未命名教材', publisher: fields.publisher || '',
      edition: fields.edition || '', isbn: fields.isbn || '', level: fields.level || '自定义',
      description: fields.description || '', createdAt: Date.now(), updatedAt: Date.now(),
      pageCount: 0, files: [], toc: [], cover: '', status: 'draft', lessonStatus: 'unassigned',
      stats: { pages: 0, textPages: 0, ocrDone: 0, failed: 0, pending: 0, entries: 0, confirmed: 0, pendingEntries: 0, lowConfidence: 0, duplicateWords: 0 }
    };
    STATE.textbooks.push(book);
    await DB.put('textbooks', book);
    return book;
  },
  async saveMeta(book, patch) {
    Object.assign(book, patch);
    return this.saveBook(book);
  },
  async loadBookData(bookId, force = false) {
    const c = TB_CACHE[bookId];
    if (c && c.loaded && !force) return c;
    const [pages, entries] = await Promise.all([
      DB.byIndex('bookpages', 'bookId', bookId),
      DB.byIndex('bookentries', 'bookId', bookId)
    ]);
    pages.sort((a, b) => a.pageNo - b.pageNo);
    entries.sort((a, b) => (a.pageNo - b.pageNo) || (a.order - b.order));
    TB_CACHE[bookId] = { loaded: true, pages, entries };
    return TB_CACHE[bookId];
  },
  invalidate(bookId) { if (TB_CACHE[bookId]) TB_CACHE[bookId].loaded = false; },
  async pages(bookId, force = false) { return (await this.loadBookData(bookId, force)).pages; },
  async entries(bookId, force = false) { return (await this.loadBookData(bookId, force)).entries; },
  async savePage(page) {
    const c = TB_CACHE[page.bookId];
    if (c) {
      const i = c.pages.findIndex(p => p.id === page.id);
      if (i >= 0) c.pages[i] = page; else c.pages.push(page);
      c.pages.sort((a, b) => a.pageNo - b.pageNo);
    }
    await DB.put('bookpages', page);
    return page;
  },
  async saveEntries(entries) {
    if (!entries || !entries.length) return;
    await DB.bulk('bookentries', entries);
    const bookId = entries[0].bookId; const c = TB_CACHE[bookId];
    if (c) {
      const ids = new Set(entries.map(e => e.id));
      c.entries = c.entries.filter(e => !ids.has(e.id)).concat(entries);
      c.entries.sort((a, b) => (a.pageNo - b.pageNo) || (a.order - b.order));
    }
  },
  async deleteEntries(ids) {
    const list = Array.isArray(ids) ? ids : [ids];
    for (const id of list) await DB.del('bookentries', id);
    Object.keys(TB_CACHE).forEach(bid => {
      const c = TB_CACHE[bid];
      if (c) c.entries = c.entries.filter(e => !list.includes(e.id));
    });
  },
  async pageImage(pageId, dataUrl) {
    if (dataUrl !== undefined) { await DB.put('bookimages', { id: pageId, dataUrl }); return dataUrl; }
    const r = await DB.get('bookimages', pageId);
    return r ? r.dataUrl : '';
  },
  async saveFile(bookId, file) {
    const rec = { id: this.newId('file'), bookId, name: file.name, size: file.size, type: file.type, blob: file, addedAt: Date.now() };
    await DB.put('bookfiles', rec);
    return rec;
  },
  async files(bookId) { return DB.byIndex('bookfiles', 'bookId', bookId); },
  async deleteFile(fileId) { await DB.del('bookfiles', fileId); },
  async deleteBook(bookId, { keepMaster = true } = {}) {
    const pages = await this.pages(bookId, true);
    const entries = await this.entries(bookId, true);
    for (const p of pages) await DB.del('bookimages', p.id);
    for (const e of entries) {
      if (!keepMaster) continue;
      await this.removeSource(e.masterWordId, e.id);
      await DB.del('bookentries', e.id);
    }
    const files = await this.files(bookId);
    for (const f of files) await DB.del('bookfiles', f.id);
    const jobs = await DB.byIndex('bookjobs', 'bookId', bookId);
    for (const j of jobs) await DB.del('bookjobs', j.id);
    // pages and remaining entries
    for (const p of pages) await DB.del('bookpages', p.id);
    const remain = await DB.byIndex('bookentries', 'bookId', bookId);
    for (const e of remain) await DB.del('bookentries', e.id);
    STATE.textbooks = STATE.textbooks.filter(b => b.id !== bookId);
    await DB.del('textbooks', bookId);
    delete TB_CACHE[bookId];
  },
  async deletePage(bookId, page) {
    const c = await this.loadBookData(bookId);
    const entries = c.entries.filter(e => e.pageNo === page.pageNo);
    for (const e of entries) { await this.removeSource(e.masterWordId, e.id); await DB.del('bookentries', e.id); }
    await DB.del('bookimages', page.id);
    await DB.del('bookpages', page.id);
    c.pages = c.pages.filter(p => p.id !== page.id);
    c.entries = c.entries.filter(e => e.pageNo !== page.pageNo);
    const book = this.getBook(bookId);
    if (book) await this.recount(book);
  },
  async removeSource(wordId, entryId) {
    if (!wordId) return;
    const w = wordById(wordId); if (!w) return;
    if (Array.isArray(w.sources)) w.sources = w.sources.filter(s => s.entryId !== entryId);
    const hasMistake = STATE.mistakes.some(m => m.refId === w.id);
    if (w.origin === 'textbook' && (!w.sources || !w.sources.length) && !hasMistake && !(w.stats && w.stats.seen > 0) && !w.note && !w.favorite) {
      STATE.words = STATE.words.filter(x => x.id !== w.id);
      await DB.del('words', w.id);
    } else {
      await DB.put('words', w);
    }
  },
  sourceFromEntry(entry, book) {
    return {
      bookId: entry.bookId, bookTitle: book.title, publisher: book.publisher || '', edition: book.edition || '',
      entryId: entry.id, partId: entry.partId || '', partTitle: entry.partTitle || '',
      lessonId: entry.lessonId || '', lessonTitle: entry.lessonTitle || '',
      order: entry.order, pageNo: entry.pageNo, printedPage: entry.printedPage || null,
      meaning: entry.meaning || '', phonetic: entry.phonetic || '', pos: entry.pos || '',
      level: entry.level || book.level || '', confirmedAt: entry.confirmed ? Date.now() : null
    };
  },
  async mergeEntryToMaster(entry, book) {
    if (!entry.word) return null;
    const norm = this.normalize(entry.word);
    let w = STATE.words.find(x => this.normalize(x.word) === norm);
    const source = this.sourceFromEntry(entry, book);
    if (!w) {
      w = {
        id: uid('word'), word: entry.word.trim(), phonetic: entry.phonetic || '', pos: entry.pos || '',
        meaning: entry.meaning || '', definition: entry.definition || '',
        senses: [], synonyms: [], antonyms: [], root: '', derivatives: [], collocations: [], examples: [], errors: [],
        difficulty: book.level === '专八' ? '高阶' : '进阶',
        category: [`教材：${book.title}`], tags: ['教材词库'], level: book.level || '', status: 'new', favorite: false, note: '',
        stats: { seen: 0, correct: 0, wrong: 0, streak: 0, lastAt: 0 },
        origin: 'textbook', sources: [source], createdAt: Date.now()
      };
      STATE.words.push(w);
    } else {
      w.sources = Array.isArray(w.sources) ? w.sources : [];
      w.sources = w.sources.filter(s => s.entryId !== entry.id);
      w.sources.push(source);
      if (!w.phonetic && entry.phonetic) w.phonetic = entry.phonetic;
      if (!w.pos && entry.pos) w.pos = entry.pos;
      if (!w.meaning && entry.meaning) w.meaning = entry.meaning;
      if (!w.definition && entry.definition) w.definition = entry.definition;
    }
    entry.masterWordId = w.id;
    entry.confirmed = true;
    await DB.put('words', w);
    await DB.put('bookentries', entry);
    return w;
  },
  async syncMasterFromEntry(entry) {
    if (!entry.masterWordId) return;
    const w = wordById(entry.masterWordId); if (!w) return;
    const normOld = this.normalize(w.word), normNew = this.normalize(entry.word);
    if (normOld !== normNew) {
      await this.removeSource(w.id, entry.id);
      entry.masterWordId = '';
      await this.mergeEntryToMaster(entry, this.getBook(entry.bookId));
      return;
    }
    w.word = entry.word.trim();
    w.phonetic = entry.phonetic || w.phonetic;
    w.pos = entry.pos || w.pos;
    w.meaning = entry.meaning || w.meaning;
    w.definition = entry.definition || w.definition;
    if (Array.isArray(w.sources)) {
      w.sources = w.sources.map(s => s.entryId === entry.id ? {
        ...s, lessonId: entry.lessonId || '', lessonTitle: entry.lessonTitle || '', order: entry.order,
        pageNo: entry.pageNo, printedPage: entry.printedPage || null, meaning: entry.meaning || '',
        phonetic: entry.phonetic || '', pos: entry.pos || '', level: entry.level || s.level || ''
      } : s);
    }
    await DB.put('words', w);
  },
  /* 供 UI 只读预检：数据层唯一准入判定的对外包装 */
  admissionCheck(entry, book) { return p1AdmissionCheck(entry, book); },
  async confirmEntries(entries, book) {
    /* P1：批量确认不再直接 merge，必须逐条走 tbConfirmEntry 的准入闸门。
       被拦截的条目返回具体原因，未通过者一律不写 confirmed。 */
    let merged = 0, skipped = 0;
    const blocked = [];
    for (const e of entries) {
      if (e.confirmed) { skipped++; continue; }
      try {
        await tbConfirmEntry(book, e, { note: '批量确认' });
        merged++;
      } catch (err) {
        skipped++;
        blocked.push({ id: e.id, word: e.word, pageNo: e.pageNo, message: err.message, reasons: err.reasons || [] });
      }
    }
    return { merged, skipped, blocked };
  },
  lessonForPage(book, pageNo) {
    const lessons = (book.toc || []).filter(t => t.type === 'lesson' && t.startPage);
    const hits = lessons.filter(l => pageNo >= +l.startPage && pageNo <= +(l.endPage || l.startPage));
    let lesson = hits.sort((a, b) => (+b.startPage) - (+a.startPage))[0];
    if (!lesson) {
      const before = lessons.filter(l => +l.startPage <= pageNo).sort((a, b) => (+b.startPage) - (+a.startPage));
      lesson = before[0] || null;
    }
    const part = lesson ? (book.toc || []).find(p => p.id === lesson.partId) : null;
    return { lesson, part };
  },
  levels(book) {
    const set = new Set();
    if (book.level) set.add(book.level);
    (TB_CACHE[book.id]?.entries || []).forEach(e => { if (e.level) set.add(e.level); });
    return Array.from(set);
  },
  lessons(book) {
    return (book.toc || []).filter(t => t.type === 'lesson').sort((a, b) => (a.order || 0) - (b.order || 0));
  },
  parts(book) {
    return (book.toc || []).filter(t => t.type === 'part').sort((a, b) => (a.order || 0) - (b.order || 0));
  },
  tocTree(book) {
    const parts = this.parts(book).map(p => ({ ...p, lessons: [] }));
    const orphans = [];
    this.lessons(book).forEach(l => {
      const p = parts.find(x => x.id === l.partId);
      if (p) p.lessons.push(l); else orphans.push(l);
    });
    return { parts, orphans };
  },
  nextTocOrder(book) {
    return (book.toc || []).reduce((n, t) => Math.max(n, t.order || 0), 0) + 1;
  },
  async assignEntriesToLessons(book) {
    const entries = await this.entries(book.id);
    const updated = [];
    entries.forEach(e => {
      if (e.lessonOverridden) return; // 人工指定过 Lesson 的词条不被目录重算覆盖
      const { lesson, part } = this.lessonForPage(book, e.pageNo);
      const nLesson = lesson ? lesson.id : '';
      const nPart = part ? part.id : '';
      if (e.lessonId !== nLesson || e.partId !== nPart || e.lessonTitle !== (lesson ? lesson.title : e.lessonTitle) && lesson) {
        e.lessonId = nLesson;
        e.partId = nPart;
        if (lesson) e.lessonTitle = lesson.title;
        if (part) e.partTitle = part.title;
        e.updatedAt = Date.now();
        updated.push(e);
      }
    });
    if (updated.length) await this.saveEntries(updated);
    return updated.length;
  },
  async recount(book) {
    const { pages, entries } = await this.loadBookData(book.id, true);
    const low = entries.filter(e => e.confidence < 0.8 || e.needsReview).length;
    const confirmed = entries.filter(e => e.confirmed).length;
    const seen = new Set(); let dup = 0;
    entries.forEach(e => { const n = this.normalize(e.word); if (seen.has(n)) dup++; else seen.add(n); });
    const stats = {
      pages: pages.length,
      textPages: pages.filter(p => p.hasText).length,
      garbledPages: pages.filter(p => p.textQuality && p.textQuality.ok === false).length,
      ocrDone: pages.filter(p => p.ocrStatus === 'done' || p.ocrStatus === 'text').length,
      failed: pages.filter(p => p.ocrStatus === 'failed').length,
      pending: pages.filter(p => !p.ocrStatus || p.ocrStatus === 'pending' || p.ocrStatus === 'processing').length,
      entries: entries.length,
      confirmed,
      pendingEntries: entries.length - confirmed,
      lowConfidence: low,
      duplicateWords: dup,
      lessons: this.lessons(book).length,
      updatedAt: Date.now()
    };
    book.stats = stats;
    if (!book.cover && pages[0]?.thumb) book.cover = pages[0].thumb;
    await this.saveBook(book);
    return stats;
  },
  async studyEntries(bookId, opts = {}) {
    const book = this.getBook(bookId);
    if (!book) return [];
    /* 正式词库：可疑词头（未经用户判定为词条）、已判非词条、人工标记无效者不得进入。
     * 这与「确认前不进入正式词库」一致；confirmed 仍由用户在词条校对页单独完成。 */
    let entries = (await this.entries(bookId))
      .filter(e => e.confirmed && e.masterWordId)
      .filter(e => !e.notEntry && !e.invalidMarked &&
        !(e.suspectHeadword && e.headwordVerdict !== 'entry'))
      /* P3：认知词表独立分类，默认学习范围不包含；需要时显式 includeCognitive */
      .filter(e => opts.includeCognitive ? true : e.vocabularyLayer !== 'cognitive');
    if (opts.partId) {
      const lessonIds = new Set(this.lessons(book).filter(l => l.partId === opts.partId).map(l => l.id));
      entries = entries.filter(e => e.partId === opts.partId || lessonIds.has(e.lessonId));
    }
    if (Array.isArray(opts.lessonIds) && opts.lessonIds.length) entries = entries.filter(e => opts.lessonIds.includes(e.lessonId));
    if (opts.level) entries = entries.filter(e => (e.level || book.level) === opts.level);
    entries.sort((a, b) => (a.pageNo - b.pageNo) || (a.order - b.order));
    const seen = new Set();
    entries = entries.filter(e => { if (seen.has(e.masterWordId)) return false; seen.add(e.masterWordId); return true; });
    /* 听写分段：按每课内部的页序对半切，前半 / 后半各一半。
       先切分再随机，保证“前半”永远是书上靠前的那一半，不会因随机漏词或重词。 */
    if (opts.lessonHalf === 'first' || opts.lessonHalf === 'second') {
      const byLesson = new Map();
      for (const e of entries) {
        const k = e.lessonId || '';
        if (!byLesson.has(k)) byLesson.set(k, []);
        byLesson.get(k).push(e);
      }
      const half = [];
      for (const list of byLesson.values()) {
        list.sort((a, b) => (a.pageNo - b.pageNo) || ((a.order || 0) - (b.order || 0)));
        const mid = Math.ceil(list.length / 2);
        half.push(...(opts.lessonHalf === 'first' ? list.slice(0, mid) : list.slice(mid)));
      }
      entries = half.sort((a, b) => (a.pageNo - b.pageNo) || ((a.order || 0) - (b.order || 0)));
    }
    if (opts.mode === 'random') entries = shuffle(entries);
    return entries;
  },
  scopeLabel(book, opts = {}) {
    if (opts.partId) { const p = (book.toc || []).find(x => x.id === opts.partId); return p ? p.title : '指定 Part'; }
    if (Array.isArray(opts.lessonIds) && opts.lessonIds.length) {
      const ls = this.lessons(book).filter(l => opts.lessonIds.includes(l.id));
      const suffix = opts.lessonHalf === 'first' ? '（前半）' : opts.lessonHalf === 'second' ? '（后半）' : '';
      if (ls.length === 1) return ls[0].title + suffix;
      return `${ls[0]?.title || ''} — ${ls[ls.length - 1]?.title || ''}${suffix}`;
    }
    return '全书';
  },
  exportRows(book, entries) {
    return entries.map(e => ({
      原书顺序: e.order, 单词: e.word, 音标: e.phonetic || '', 词性: e.pos || '', 中文释义: e.meaning || '',
      英文释义: e.definition || '', 词汇等级: e.level || book.level || '', Part: e.partTitle || '', Lesson: e.lessonTitle || '', PDF页码: e.pageNo || '',
      印刷页码: e.printedPage || '', 置信度: e.confidence != null ? e.confidence : '', 状态: e.confirmed ? '已确认' : '待确认'
    }));
  }
};

function tbBookProgress(book) {
  const s = book.stats || {};
  const total = s.pages || book.pageCount || 0;
  const done = (s.ocrDone || 0);
  return total ? Math.round(done / total * 100) : 0;
}

function tbSourceBadge(m) {
  if (!m || !m.bookTitle) return '';
  return `<span class="badge purple" title="${esc(m.bookTitle)}">${esc(m.lessonTitle || m.bookTitle)}</span>`;
}
