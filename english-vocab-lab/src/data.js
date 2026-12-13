/* ============================================================
   English Vocabulary Lab — 预置词库
   音标采用英式（BrE）为主的 IPA，标注美式差异时用 ~ 分隔。
   所有例句与翻译均为教学用示例，不宣称来自任何官方词表。
   ============================================================ */

const CATEGORIES = [
  '四级词汇', '六级词汇', '考研英语', '雅思核心词汇', '托福核心词汇',
  '学术英语', '日常基础词汇', '高频动词', '高频形容词', '高频副词',
  '易混淆词汇', '高频固定搭配'
];

const STATUS_LABEL = {
  new: '未学习', learning: '学习中', shaky: '尚未掌握',
  basic: '基本掌握', mastered: '已掌握'
};

const DIFFICULTIES = ['基础', '进阶', '高阶'];

const SEED_WORDS = [
  {
    id: 'w-important', word: 'important', phonetic: '/ɪmˈpɔːtnt/', pos: 'adj.',
    meaning: '重要的；有重大影响的', definition: 'having a great effect or influence on someone or something',
    senses: [{ zh: '重要的（修饰事物）', en: 'mattering a lot to a situation' }, { zh: '有地位的（修饰人）', en: 'having power or influence' }],
    synonyms: ['significant', 'crucial', 'vital', 'essential'], antonyms: ['trivial', 'minor', 'unimportant'],
    root: '源自拉丁语 importare「带入、引入」，词根 port- 表示「携带」',
    derivatives: ['importance n. 重要性', 'importantly adv. 重要地', 'unimportant adj. 不重要的'],
    collocations: ['play an important role in', 'an important factor', 'it is important to do sth'],
    examples: [
      { en: 'Sleep plays an important role in memory consolidation.', zh: '睡眠在记忆巩固中起着重要作用。' },
      { en: 'It is important to read the instructions before you start.', zh: '开始之前阅读说明很重要。' },
      { en: 'She is an important figure in the local community.', zh: '她是当地社区一位有影响力的人物。' }
    ],
    errors: ['比较级是 more important，不是 importanter。', 'It is important that... 在正式语体中常用动词原形（虚拟语气），如 It is important that he be informed.'],
    difficulty: '基础', category: ['四级词汇', '高频形容词', '易混淆词汇', '日常基础词汇'],
    tags: ['核心', '写作常用'], status: 'new'
  },
  {
    id: 'w-significant', word: 'significant', phonetic: '/sɪɡˈnɪfɪkənt/', pos: 'adj.',
    meaning: '重要的；显著的；有意义的', definition: 'large or important enough to have a noticeable effect or to be worth attention',
    senses: [{ zh: '显著的（数量、变化）', en: 'large enough to be noticed or measured' }, { zh: '有意义的（非偶然）', en: 'having meaning, especially in a statistical sense' }],
    synonyms: ['important', 'substantial', 'considerable', 'meaningful'], antonyms: ['insignificant', 'negligible', 'trivial'],
    root: 'significare（表示、意味）← signum「记号」+ facere「做」',
    derivatives: ['significance n. 重要性；意义', 'significantly adv. 显著地', 'insignificant adj. 微不足道的'],
    collocations: ['a significant increase in', 'statistically significant', 'a significant difference'],
    examples: [
      { en: 'There has been a significant increase in online learning over the past decade.', zh: '过去十年，在线学习出现了显著增长。' },
      { en: 'The difference between the two groups was statistically significant.', zh: '两组之间的差异在统计上是显著的。' },
      { en: 'Her resignation was a significant moment in the company’s history.', zh: '她的辞职是公司历史上的一个重要时刻。' }
    ],
    errors: ['修饰“重要的”普通事物时，用 significant 往往暗示“可观察、可衡量”，不宜与 essential（必不可少）混用。', '不要写作 signifiant 或 significant 拼成 signficant。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频形容词', '易混淆词汇'],
    tags: ['学术', '数据描述'], status: 'new'
  },
  {
    id: 'w-essential', word: 'essential', phonetic: '/ɪˈsenʃl/', pos: 'adj. / n.',
    meaning: '必不可少的；本质的；（复数）必需品', definition: 'completely necessary; relating to the most basic nature of something',
    senses: [{ zh: '必不可少的', en: 'absolutely necessary' }, { zh: '本质的、核心的', en: 'relating to the basic nature of something' }, { zh: 'n. 要素、必需品', en: 'a basic thing that you cannot live without' }],
    synonyms: ['necessary', 'vital', 'indispensable', 'crucial'], antonyms: ['optional', 'unnecessary', 'dispensable'],
    root: 'essentia「本质」← esse「存在」',
    derivatives: ['essence n. 本质；精华', 'essentially adv. 本质上；基本上', 'non-essential adj. 非必需的'],
    collocations: ['be essential to/for', 'an essential part of', 'the bare essentials'],
    examples: [
      { en: 'Water is essential for all forms of life.', zh: '水对所有生命形式都是必不可少的。' },
      { en: 'Trust is an essential part of any healthy relationship.', zh: '信任是任何健康关系必不可少的一部分。' },
      { en: 'We only packed the bare essentials for the trip.', zh: '这次旅行我们只带了最基本的必需品。' }
    ],
    errors: ['essential 后接名词时用介词 to 或 for，不用 essential of。', 'essential 表示“必需”时通常不作定语修饰人：不说 an essential person。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频形容词', '易混淆词汇'],
    tags: ['核心', '写作常用'], status: 'new'
  },
  {
    id: 'w-crucial', word: 'crucial', phonetic: '/ˈkruːʃl/', pos: 'adj.',
    meaning: '至关重要的；决定性的', definition: 'extremely important because it will determine the success or failure of something',
    senses: [{ zh: '决定成败的', en: 'decisive for the outcome' }, { zh: '关键的（时刻/因素）', en: 'critical in a particular process' }],
    synonyms: ['critical', 'decisive', 'essential', 'pivotal'], antonyms: ['minor', 'secondary', 'peripheral'],
    root: '源自拉丁语 crux「十字、症结」，crucial 原义为「十字路口的」→ 需抉择的、关键的',
    derivatives: ['crucially adv. 关键地', 'crux n. 症结；关键'],
    collocations: ['play a crucial role in', 'at a crucial moment', 'be crucial to/for'],
    examples: [
      { en: 'The next few weeks will be crucial for the project’s success.', zh: '接下来几周对项目的成败至关重要。' },
      { en: 'Early diagnosis plays a crucial role in effective treatment.', zh: '早期诊断对有效治疗起着关键作用。' },
      { en: 'She made a crucial decision to change careers at thirty.', zh: '她在三十岁时做出了转行的关键决定。' }
    ],
    errors: ['crucial 强调“决定性”，不是所有“重要”都能替换；形容一般重要性时用 important 更自然。', '注意发音 /ˈkruːʃl/，不要读成 /ˈkrʌʃl/。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '雅思核心词汇', '学术英语', '高频形容词', '易混淆词汇'],
    tags: ['核心', '写作常用'], status: 'new'
  },
  {
    id: 'w-vital', word: 'vital', phonetic: '/ˈvaɪtl/', pos: 'adj.',
    meaning: '至关重要的；维持生命所必需的；充满活力的', definition: 'necessary for life or for something to succeed; full of energy',
    senses: [{ zh: '生命必需的', en: 'necessary for living' }, { zh: '至关重要的', en: 'extremely important for success' }, { zh: '充满活力的', en: 'full of energy and life' }],
    synonyms: ['essential', 'crucial', 'indispensable', 'lively'], antonyms: ['trivial', 'unimportant', 'lifeless'],
    root: 'vita「生命」→ vital「与生命有关的」',
    derivatives: ['vitality n. 活力；生命力', 'vitally adv. 极其重要地', 'revitalize v. 使复兴'],
    collocations: ['play a vital role in', 'be vital to/for', 'vital organs', 'of vital importance'],
    examples: [
      { en: 'The heart is one of the body’s vital organs.', zh: '心脏是人体的重要器官之一。' },
      { en: 'Clear communication is vital to effective teamwork.', zh: '清晰的沟通对高效团队合作至关重要。' },
      { en: 'At seventy, she remains remarkably vital and curious.', zh: '七十岁的她依然精力充沛、充满好奇。' }
    ],
    errors: ['vital 作“至关重要”讲时通常不作前置定语修饰普通名词，不说 a vital meeting。', 'of vital importance 是固定搭配，不要再加 very。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '雅思核心词汇', '高频形容词', '易混淆词汇'],
    tags: ['核心'], status: 'new'
  },
  {
    id: 'w-commit', word: 'commit', phonetic: '/kəˈmɪt/', pos: 'v.',
    meaning: '犯（罪、错）；承诺；投入（时间、精力）', definition: 'to do something wrong or illegal; to promise to do something; to give time or effort to something',
    senses: [{ zh: '犯（罪/错误）', en: 'to carry out a crime or mistake' }, { zh: '承诺、致力于', en: 'to dedicate yourself to a cause or action' }, { zh: '投入资源', en: 'to spend money, time or effort on something' }],
    synonyms: ['dedicate', 'devote', 'pledge', 'perpetrate'], antonyms: ['abandon', 'withdraw', 'neglect'],
    root: 'com-（一起）+ mittere（送出）→「交付、托付」',
    derivatives: ['commitment n. 承诺；投入', 'committed adj. 尽心尽力的', 'commission n. 委托；委员会'],
    collocations: ['commit a crime', 'commit oneself to', 'be committed to doing sth', 'commit resources to'],
    examples: [
      { en: 'The company has committed itself to reducing carbon emissions by 2030.', zh: '该公司承诺到 2030 年减少碳排放。' },
      { en: 'He was accused of committing fraud.', zh: '他被指控犯有欺诈罪。' },
      { en: 'She commits two hours a day to practicing the piano.', zh: '她每天投入两小时练钢琴。' }
    ],
    errors: ['be committed to 中的 to 是介词，后接动名词：be committed to improving，不是 to improve。', 'commit a crime 不能说 do a crime（口语中 commit 更正式、更准确）。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词', '高频固定搭配'],
    tags: ['核心', '搭配重点'], status: 'new'
  },
  {
    id: 'w-assume', word: 'assume', phonetic: '/əˈsjuːm/ (BrE) /əˈsuːm/ (AmE)', pos: 'v.',
    meaning: '假定；承担（责任、角色）；呈现（面貌）', definition: 'to think something is true without proof; to take on a responsibility or quality',
    senses: [{ zh: '未经证实地认为', en: 'to believe something without proof' }, { zh: '承担责任/权力', en: 'to take on responsibility or control' }, { zh: '呈现出（特征）', en: 'to begin to have a particular quality' }],
    synonyms: ['presume', 'suppose', 'take on', 'undertake'], antonyms: ['verify', 'prove', 'relinquish'],
    root: 'ad-（向）+ sumere（拿取）→「拿来当作自己的」',
    derivatives: ['assumption n. 假定；承担', 'assumed adj. 假定的；假装的', 'assuming conj. 假如'],
    collocations: ['assume responsibility for', 'it is assumed that', 'assume that', 'assume a role'],
    examples: [
      { en: 'We should not assume that everyone has reliable internet access.', zh: '我们不应假定每个人都有可靠的网络接入。' },
      { en: 'She assumed responsibility for the team after the manager left.', zh: '经理离开后，她承担起了团队的责任。' },
      { en: 'The problem has assumed a new urgency.', zh: '这个问题呈现出新的紧迫性。' }
    ],
    errors: ['assume 与 presume 不同：assume 常指“无充分证据地假定”，presume 更偏向“有理由地推定”。', 'assume 后接 that 从句时 that 可省略，但正式写作建议保留。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词', '易混淆词汇'],
    tags: ['易混', '写作常用'], status: 'new'
  },
  {
    id: 'w-presume', word: 'presume', phonetic: '/prɪˈzjuːm/ (BrE) /prɪˈzuːm/ (AmE)', pos: 'v.',
    meaning: '推定；假定（有依据）；擅自', definition: 'to believe something is true because it is likely, though not certain; to do something without permission',
    senses: [{ zh: '有理由地推定', en: 'to suppose something is true based on probability' }, { zh: '擅自、冒昧', en: 'to do something you have no right to do' }],
    synonyms: ['assume', 'suppose', 'surmise', 'dare'], antonyms: ['verify', 'disprove'],
    root: 'prae-（预先）+ sumere（拿取）→「预先拿来当作真的」',
    derivatives: ['presumption n. 推定；放肆', 'presumably adv. 大概；据推测', 'presumptuous adj. 冒昧的'],
    collocations: ['presume that', 'be presumed innocent', 'presume to do sth', 'presumably because'],
    examples: [
      { en: 'Everyone is presumed innocent until proven guilty.', zh: '在被证明有罪之前，每个人都应被推定为无罪。' },
      { en: 'I presume you’ve already read the report, since you’re asking about the details.', zh: '既然你在问细节，我猜你已经读过报告了。' },
      { en: 'I wouldn’t presume to tell you how to do your job.', zh: '我不会冒昧地教你如何做你的工作。' }
    ],
    errors: ['presume 不是 assume 的正式替换词；两者的证据强度不同。', 'presumably 是副词，不要与 presumable 混用。'],
    difficulty: '高阶', category: ['考研英语', '雅思核心词汇', '学术英语', '高频动词', '易混淆词汇'],
    tags: ['易混'], status: 'new'
  },
  {
    id: 'w-indicate', word: 'indicate', phonetic: '/ˈɪndɪkeɪt/', pos: 'v.',
    meaning: '表明；指示；暗示', definition: 'to show that something is true or likely, often by giving a sign or piece of evidence',
    senses: [{ zh: '（数据/迹象）表明', en: 'to be a sign of something' }, { zh: '指示（方向/位置）', en: 'to point to or show something' }, { zh: '暗示（态度）', en: 'to show an intention or feeling indirectly' }],
    synonyms: ['show', 'suggest', 'demonstrate', 'signal'], antonyms: ['conceal', 'hide', 'contradict'],
    root: 'in-（向）+ dicare（宣告）→「指出、宣告」',
    derivatives: ['indication n. 迹象；指示', 'indicator n. 指标；指示器', 'indicative adj. 表明的'],
    collocations: ['indicate that', 'indicate a preference for', 'early indications suggest', 'be indicative of'],
    examples: [
      { en: 'The survey indicates that most employees would prefer flexible hours.', zh: '调查表明，多数员工更愿意弹性工作。' },
      { en: 'A flashing red light indicates that the battery is low.', zh: '闪烁的红灯表示电量不足。' },
      { en: 'He indicated his willingness to help by nodding.', zh: '他点头表示愿意帮忙。' }
    ],
    errors: ['indicate 后接 that 从句最自然；indicate sb to do 不是常用结构。', '数据“表明”用 indicate/suggest，不宜用 prove（除非确实证明）。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词', '易混淆词汇'],
    tags: ['学术写作'], status: 'new'
  },
  {
    id: 'w-demonstrate', word: 'demonstrate', phonetic: '/ˈdemənstreɪt/', pos: 'v.',
    meaning: '证明；演示；示范；游行示威', definition: 'to show clearly that something is true, or to show how something works',
    senses: [{ zh: '用证据证明', en: 'to prove something with evidence' }, { zh: '演示、示范', en: 'to show how to do something' }, { zh: '示威', en: 'to protest in public' }],
    synonyms: ['prove', 'show', 'illustrate', 'display'], antonyms: ['disprove', 'conceal'],
    root: 'de-（完全）+ monstrare（展示）→「完全展示出来」',
    derivatives: ['demonstration n. 演示；示威', 'demonstrative adj. 说明的；感情外露的', 'demonstrably adv. 明显地'],
    collocations: ['demonstrate that', 'demonstrate how to do sth', 'demonstrate the ability to', 'demonstrate against'],
    examples: [
      { en: 'The study demonstrates that regular exercise can improve mood.', zh: '该研究表明，规律运动可以改善情绪。' },
      { en: 'The instructor demonstrated how to use the microscope.', zh: '讲师演示了如何使用显微镜。' },
      { en: 'Thousands of people demonstrated against the new law.', zh: '数千人游行反对这项新法律。' }
    ],
    errors: ['demonstrate 作“证明”讲时语气比 show 强，通常需要证据支撑。', '不要与 remonstrate（抗议、告诫）混淆。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词', '易混淆词汇'],
    tags: ['学术写作'], status: 'new'
  },
  {
    id: 'w-acquire', word: 'acquire', phonetic: '/əˈkwaɪə(r)/', pos: 'v.',
    meaning: '获得；习得（知识、技能）；购得', definition: 'to gain something, especially knowledge, a skill, or a habit, often gradually',
    senses: [{ zh: '习得（语言/技能）', en: 'to learn or develop a skill over time' }, { zh: '购得、取得（资产）', en: 'to buy or obtain an asset' }],
    synonyms: ['obtain', 'gain', 'attain', 'develop'], antonyms: ['lose', 'forfeit', 'shed'],
    root: 'ad-（向）+ quaerere（寻求）→「寻求而得到」',
    derivatives: ['acquisition n. 获得；收购；习得', 'acquisitive adj. 渴望获得的', 'acquired adj. 后天获得的'],
    collocations: ['acquire knowledge', 'acquire a skill', 'language acquisition', 'acquire a taste for'],
    examples: [
      { en: 'Children acquire language through interaction rather than memorizing rules.', zh: '儿童通过互动习得语言，而非背诵规则。' },
      { en: 'The firm acquired a smaller competitor last year.', zh: '该公司去年收购了一家较小的竞争对手。' },
      { en: 'She acquired a taste for coffee while living in Italy.', zh: '她在意大利生活期间养成了喝咖啡的习惯。' }
    ],
    errors: ['“学到知识”用 acquire knowledge，不用 learn knowledge（learn 的宾语通常是技能或事实）。', 'acquire 强调逐渐获得，不适合描述瞬间拿到某物（用 get/pick up）。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词'],
    tags: ['学术', '易混'], status: 'new'
  },
  {
    id: 'w-obtain', word: 'obtain', phonetic: '/əbˈteɪn/', pos: 'v.',
    meaning: '（通过努力或申请）获得；通用', definition: 'to get something, especially by making an effort or asking for it officially',
    senses: [{ zh: '经申请/努力取得', en: 'to get something through effort or request' }, { zh: '（规则、条件）通行、存在', en: 'to be established or accepted as a rule' }],
    synonyms: ['acquire', 'secure', 'procure', 'gain'], antonyms: ['lose', 'surrender'],
    root: 'ob-（朝向）+ tenere（握住）→「握在手中」',
    derivatives: ['obtainable adj. 可获得的', 'obtainment n. 获得（较少用）'],
    collocations: ['obtain permission', 'obtain a degree', 'obtain information', 'obtain a visa'],
    examples: [
      { en: 'You must obtain written permission before reproducing the images.', zh: '复制这些图片前必须获得书面许可。' },
      { en: 'She obtained a master’s degree in economics.', zh: '她获得了经济学硕士学位。' },
      { en: 'The same rule obtains in all member states.', zh: '同样的规则适用于所有成员国。' }
    ],
    errors: ['obtain 较正式，日常口语中“拿到”更常用 get。', 'obtain 不与 knowledge 搭配表“学习知识”，应用 acquire knowledge。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词', '易混淆词汇'],
    tags: ['正式'], status: 'new'
  },
  {
    id: 'w-maintain', word: 'maintain', phonetic: '/meɪnˈteɪn/', pos: 'v.',
    meaning: '维持；保养；坚持声称', definition: 'to keep something at the same level or in good condition; to state something firmly',
    senses: [{ zh: '维持（水平/状态）', en: 'to keep something continuing at the same level' }, { zh: '保养（设备/建筑）', en: 'to keep something in good condition' }, { zh: '坚持声称', en: 'to insist that something is true' }],
    synonyms: ['sustain', 'preserve', 'uphold', 'insist'], antonyms: ['neglect', 'abandon', 'discontinue'],
    root: 'manu（手）+ tenere（握住）→「用手握住、保持」',
    derivatives: ['maintenance n. 维护；维持', 'maintainable adj. 可维持的'],
    collocations: ['maintain a balance', 'maintain that', 'maintain contact with', 'maintain standards'],
    examples: [
      { en: 'It is difficult to maintain a work-life balance in a demanding job.', zh: '在高压工作中很难保持工作与生活的平衡。' },
      { en: 'He maintained that he had never seen the document.', zh: '他坚称自己从未见过那份文件。' },
      { en: 'The building is expensive to maintain.', zh: '这栋建筑的维护费用很高。' }
    ],
    errors: ['maintain 作“坚持声称”讲时后接 that 从句，语气比 say 更强。', 'maintenance 的拼写是 -ten-，不要写成 maintainance。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词'],
    tags: ['写作常用'], status: 'new'
  },
  {
    id: 'w-achieve', word: 'achieve', phonetic: '/əˈtʃiːv/', pos: 'v.',
    meaning: '实现；达到；取得（成绩）', definition: 'to succeed in reaching a goal, especially after effort',
    senses: [{ zh: '实现目标', en: 'to reach a goal' }, { zh: '取得（成绩/效果）', en: 'to produce a result' }],
    synonyms: ['attain', 'accomplish', 'reach', 'fulfil'], antonyms: ['fail', 'miss', 'lose'],
    root: '古法语 achever「完成，达到终点」← a chef（到头）',
    derivatives: ['achievement n. 成就；实现', 'achievable adj. 可实现的', 'achiever n. 成功者'],
    collocations: ['achieve a goal', 'achieve success', 'achieve a balance', 'a sense of achievement'],
    examples: [
      { en: 'She achieved her goal of running a marathon before turning forty.', zh: '她在四十岁前实现了跑马拉松的目标。' },
      { en: 'The reforms achieved only limited success.', zh: '这些改革只取得了有限的成功。' },
      { en: 'Finishing the project gave him a real sense of achievement.', zh: '完成这个项目让他真正有了成就感。' }
    ],
    errors: ['achieve 的宾语通常是目标、成功、结果，不接人：不说 achieve him。', 'achieve 与 attain 都可表“达到”，但 attain 更正式，常接 level/standard。'],
    difficulty: '进阶', category: ['四级词汇', '六级词汇', '高频动词', '日常基础词汇'],
    tags: ['核心'], status: 'new'
  },
  {
    id: 'w-approach', word: 'approach', phonetic: '/əˈprəʊtʃ/', pos: 'n. / v.',
    meaning: '方法；接近；处理', definition: 'a way of dealing with something; to come near or deal with a problem',
    senses: [{ zh: 'n. 方法、途径', en: 'a way of dealing with a situation' }, { zh: 'v. 接近', en: 'to come nearer to someone or something' }, { zh: 'v. 着手处理', en: 'to start dealing with a problem' }],
    synonyms: ['method', 'strategy', 'near', 'tackle'], antonyms: ['retreat', 'avoid', 'withdraw'],
    root: 'ad-（向）+ prope（近）→「靠近」',
    derivatives: ['approachable adj. 平易近人的', 'approaching adj. 即将到来的'],
    collocations: ['take an approach to', 'a practical approach', 'approach a problem', 'as winter approaches'],
    examples: [
      { en: 'We need a more practical approach to reducing waste.', zh: '我们需要更务实的方法来减少浪费。' },
      { en: 'As the deadline approaches, the team is working longer hours.', zh: '随着截止日期临近，团队工作时间越来越长。' },
      { en: 'She approached the problem from a completely different angle.', zh: '她从一个完全不同的角度处理这个问题。' }
    ],
    errors: ['approach 作名词时接介词 to：an approach to solving the problem，不是 approach of。', 'approach 作动词是及物动词，直接接宾语：approach the building，不加 to。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词', '高频固定搭配'],
    tags: ['写作常用', '搭配重点'], status: 'new'
  },
  {
    id: 'w-consider', word: 'consider', phonetic: '/kənˈsɪdə(r)/', pos: 'v.',
    meaning: '考虑；认为；顾及', definition: 'to think about something carefully; to regard someone or something in a particular way',
    senses: [{ zh: '考虑（做某事）', en: 'to think about doing something' }, { zh: '认为、视为', en: 'to regard as' }, { zh: '顾及（感受）', en: 'to take feelings into account' }],
    synonyms: ['contemplate', 'regard', 'deem', 'weigh'], antonyms: ['ignore', 'dismiss', 'overlook'],
    root: 'com-（一起）+ sidus（星）→ 原义「观察星象」→ 仔细思考',
    derivatives: ['consideration n. 考虑；体贴', 'considerate adj. 体贴的', 'considerable adj. 相当大的'],
    collocations: ['consider doing sth', 'consider sb/sth (to be) sth', 'take into consideration', 'all things considered'],
    examples: [
      { en: 'We are considering moving to a smaller apartment.', zh: '我们正在考虑搬到小一点的公寓。' },
      { en: 'Many critics consider the novel a masterpiece.', zh: '许多评论家认为这部小说是杰作。' },
      { en: 'She never considers other people’s feelings.', zh: '她从不顾及别人的感受。' }
    ],
    errors: ['consider 后接动名词，不接不定式：consider going，不是 consider to go。', 'consider sb to be... 中 to be 可省略，但 consider as 不是标准搭配（regard as 才用 as）。'],
    difficulty: '进阶', category: ['四级词汇', '六级词汇', '考研英语', '高频动词'],
    tags: ['核心', '语法重点'], status: 'new'
  },
  {
    id: 'w-determine', word: 'determine', phonetic: '/dɪˈtɜːmɪn/', pos: 'v.',
    meaning: '决定；确定；下决心', definition: 'to decide something or discover the facts about it; to make a firm decision',
    senses: [{ zh: '决定（结果）', en: 'to control or decide the result' }, { zh: '查明、确定', en: 'to find out exactly' }, { zh: '下决心', en: 'to decide firmly' }],
    synonyms: ['decide', 'establish', 'ascertain', 'resolve'], antonyms: ['hesitate', 'waver'],
    root: 'de-（完全）+ terminare（限定界限）→「划定界限」',
    derivatives: ['determination n. 决心；确定', 'determined adj. 坚定的', 'determinant n. 决定因素'],
    collocations: ['determine whether', 'be determined to do', 'determine the cause of', 'largely determined by'],
    examples: [
      { en: 'Your attitude often determines how well you cope with stress.', zh: '你的态度往往决定你应对压力的能力。' },
      { en: 'Investigators are trying to determine the cause of the fire.', zh: '调查人员正试图确定火灾原因。' },
      { en: 'She was determined to finish the race despite the injury.', zh: '尽管受伤，她仍决心跑完比赛。' }
    ],
    errors: ['be determined to do 表示“决心做”，其中 determined 是形容词；determine to do 则强调动作。', 'determine 不接 that + should 的虚拟结构表“决定”，decide 更常用。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词'],
    tags: ['学术'], status: 'new'
  },
  {
    id: 'w-establish', word: 'establish', phonetic: '/ɪˈstæblɪʃ/', pos: 'v.',
    meaning: '建立；确立；证实', definition: 'to start something that is intended to last; to prove or make clear',
    senses: [{ zh: '建立（机构/关系）', en: 'to set up an organization or relationship' }, { zh: '确立（事实/地位）', en: 'to make something accepted or proven' }],
    synonyms: ['found', 'create', 'prove', 'institute'], antonyms: ['abolish', 'dissolve', 'disprove'],
    root: 'stabilis「稳固的」← stare「站立」',
    derivatives: ['establishment n. 建立；机构', 'established adj. 已确立的；老牌的'],
    collocations: ['establish a relationship', 'establish the fact that', 'well-established', 'establish oneself as'],
    examples: [
      { en: 'The university was established in 1898.', zh: '这所大学建于 1898 年。' },
      { en: 'The report establishes a clear link between smoking and lung cancer.', zh: '该报告确立了吸烟与肺癌之间的明确联系。' },
      { en: 'She has established herself as a leading expert in the field.', zh: '她已确立了自己在该领域的领先专家地位。' }
    ],
    errors: ['establish 强调“建立并使其稳固”，短暂的一次性动作宜用 set up。', ' establishment 可指“机构”，也可指“当权派”，注意语境。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词'],
    tags: ['学术'], status: 'new'
  },
  {
    id: 'w-evaluate', word: 'evaluate', phonetic: '/ɪˈvæljueɪt/', pos: 'v.',
    meaning: '评估；评价', definition: 'to judge the value, quality or importance of something after careful thought',
    senses: [{ zh: '评估效果/表现', en: 'to assess performance or effectiveness' }, { zh: '估价', en: 'to calculate the value of something' }],
    synonyms: ['assess', 'appraise', 'judge', 'gauge'], antonyms: ['ignore', 'overlook'],
    root: 'ex-（出）+ valere（有价值）→「把价值算出来」',
    derivatives: ['evaluation n. 评估', 'evaluative adj. 评价性的'],
    collocations: ['evaluate performance', 'evaluate the effectiveness of', 'carefully evaluate', 'evaluate against criteria'],
    examples: [
      { en: 'The committee will evaluate each proposal against the same criteria.', zh: '委员会将用同一套标准评估每份提案。' },
      { en: 'Teachers need time to evaluate students’ progress.', zh: '教师需要时间评估学生的进步。' },
      { en: 'It is too early to evaluate the impact of the policy.', zh: '现在评估该政策的影响还为时过早。' }
    ],
    errors: ['evaluate 后直接接宾语，不加 on：evaluate the results。', 'evaluate 比 assess 更强调“依据标准判断价值”，不要一律互换。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '雅思核心词汇', '学术英语', '高频动词'],
    tags: ['学术写作'], status: 'new'
  },
  {
    id: 'w-require', word: 'require', phonetic: '/rɪˈkwaɪə(r)/', pos: 'v.',
    meaning: '需要；要求；规定', definition: 'to need something, or to officially demand it',
    senses: [{ zh: '需要', en: 'to need something' }, { zh: '要求、规定', en: 'to demand something officially' }],
    synonyms: ['need', 'demand', 'call for', 'necessitate'], antonyms: ['offer', 'provide', 'waive'],
    root: 're-（反复）+ quaerere（寻求）→「不断寻求」',
    derivatives: ['requirement n. 要求；必要条件', 'required adj. 必需的', 'requisite adj. 必需的'],
    collocations: ['require sb to do sth', 'be required by law', 'require attention', 'meet the requirements'],
    examples: [
      { en: 'All applicants are required to submit two references.', zh: '所有申请人都必须提交两封推荐信。' },
      { en: 'This plant requires very little water.', zh: '这种植物需要的水很少。' },
      { en: 'The job requires a high level of attention to detail.', zh: '这份工作需要高度的注重细节能力。' }
    ],
    errors: ['require 后接 that 从句时，正式语体用动词原形（虚拟语气）：require that he submit...。', 'require 不用于进行时表“需要”：不说 The job is requiring...。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '高频动词', '高频固定搭配'],
    tags: ['语法重点'], status: 'new'
  },
  {
    id: 'w-provide', word: 'provide', phonetic: '/prəˈvaɪd/', pos: 'v.',
    meaning: '提供；规定；（为将来）做准备', definition: 'to give someone something they need; to state a rule in a law or agreement',
    senses: [{ zh: '提供（物品/信息）', en: 'to give something to someone' }, { zh: '（法律）规定', en: 'to state a rule officially' }, { zh: 'provide for 供养/预备', en: 'to support or prepare for the future' }],
    synonyms: ['supply', 'offer', 'furnish', 'deliver'], antonyms: ['withhold', 'deny', 'take away'],
    root: 'pro-（向前）+ videre（看见）→「预见到并准备」',
    derivatives: ['provision n. 供应；条款', 'provider n. 提供者', 'provided conj. 假如'],
    collocations: ['provide sb with sth', 'provide sth for sb', 'provide access to', 'provided that'],
    examples: [
      { en: 'The hotel provides guests with free breakfast.', zh: '酒店为客人提供免费早餐。' },
      { en: 'The study provides valuable insight into consumer behavior.', zh: '这项研究为消费者行为提供了宝贵见解。' },
      { en: 'The contract provides that either party may terminate it with 30 days’ notice.', zh: '合同规定任何一方可提前 30 天通知终止。' }
    ],
    errors: ['provide sb sth 不是标准结构；用 provide sb with sth 或 provide sth for sb。', 'provided that 引导条件状语从句，provided 不是被动语态。'],
    difficulty: '基础', category: ['四级词汇', '六级词汇', '考研英语', '高频动词', '日常基础词汇', '高频固定搭配'],
    tags: ['核心', '搭配重点'], status: 'new'
  },
  {
    id: 'w-reduce', word: 'reduce', phonetic: '/rɪˈdjuːs/ (BrE) /rɪˈduːs/ (AmE)', pos: 'v.',
    meaning: '减少；降低；使沦为', definition: 'to make something smaller in size, amount or importance',
    senses: [{ zh: '减少数量/程度', en: 'to make something smaller' }, { zh: '使陷入（不良状态）', en: 'to force someone into a worse state' }, { zh: '（烹饪）收汁', en: 'to make a liquid thicker by boiling' }],
    synonyms: ['decrease', 'lower', 'cut', 'diminish'], antonyms: ['increase', 'raise', 'expand'],
    root: 're-（向后）+ ducere（引导）→「引回、降低」',
    derivatives: ['reduction n. 减少；折扣', 'reducible adj. 可减少的'],
    collocations: ['reduce the risk of', 'reduce costs', 'reduce sth by 20%', 'be reduced to'],
    examples: [
      { en: 'Regular exercise can reduce the risk of heart disease.', zh: '规律运动可以降低患心脏病的风险。' },
      { en: 'The company plans to reduce its workforce by ten percent.', zh: '公司计划裁减百分之十的员工。' },
      { en: 'He was reduced to tears by the news.', zh: '这个消息让他不禁落泪。' }
    ],
    errors: ['reduce by 表示“减少了多少”，reduce to 表示“减少到多少”，二者不能混用。', 'reduce 是及物动词，不能说 The number reduced；应说 The number was reduced / decreased。'],
    difficulty: '基础', category: ['四级词汇', '六级词汇', '高频动词', '日常基础词汇', '高频固定搭配'],
    tags: ['核心', '搭配重点'], status: 'new'
  },
  {
    id: 'w-increase', word: 'increase', phonetic: '/ɪnˈkriːs/ (v.) /ˈɪŋkriːs/ (n.)', pos: 'v. / n.',
    meaning: '增加；增长', definition: 'to become larger in amount or size, or to make something larger',
    senses: [{ zh: 'v. 增加', en: 'to make or become larger' }, { zh: 'n. 增长、增幅', en: 'a rise in amount' }],
    synonyms: ['rise', 'grow', 'expand', 'raise'], antonyms: ['decrease', 'reduce', 'decline'],
    root: 'in-（向内）+ crescere（生长）→「在……上生长」',
    derivatives: ['increasing adj. 不断增加的', 'increasingly adv. 越来越', 'increment n. 增量'],
    collocations: ['increase awareness of', 'a sharp increase in', 'increase by 15%', 'be on the increase'],
    examples: [
      { en: 'The campaign aims to increase awareness of mental health issues.', zh: '这项活动旨在提高人们对心理健康问题的认识。' },
      { en: 'Sales increased by 15 percent last quarter.', zh: '上季度销售额增长了 15%。' },
      { en: 'There has been a sharp increase in housing costs.', zh: '住房成本急剧上升。' }
    ],
    errors: ['名词重音在前 /ˈɪŋkriːs/，动词重音在后 /ɪnˈkriːs/。', 'increase 作不及物动词时主语是数量本身；increase sth 才是及物用法。'],
    difficulty: '基础', category: ['四级词汇', '六级词汇', '高频动词', '日常基础词汇', '高频固定搭配'],
    tags: ['核心', '发音重点'], status: 'new'
  },
  {
    id: 'w-affect', word: 'affect', phonetic: '/əˈfekt/', pos: 'v.',
    meaning: '影响；使感动；（疾病）侵袭', definition: 'to produce a change in someone or something; to make someone feel strong emotion',
    senses: [{ zh: '影响（结果/状态）', en: 'to have an effect on' }, { zh: '使感动', en: 'to move someone emotionally' }, { zh: '（疾病）侵袭', en: 'to attack a part of the body' }],
    synonyms: ['influence', 'impact', 'alter', 'move'], antonyms: ['leave unchanged', 'spare'],
    root: 'ad-（向）+ facere（做）→「对……做某事」',
    derivatives: ['affected adj. 受影响的；做作的', 'affective adj. 情感的', 'affection n. 喜爱'],
    collocations: ['be affected by', 'affect the outcome', 'seriously affect', 'affect sb deeply'],
    examples: [
      { en: 'The new policy will affect thousands of small businesses.', zh: '新政策将影响数千家小企业。' },
      { en: 'The disease mainly affects older people.', zh: '这种疾病主要影响老年人。' },
      { en: 'She was deeply affected by the story.', zh: '她深深被这个故事打动。' }
    ],
    errors: ['affect 是动词，effect 通常作名词：The policy affected us / had an effect on us。', '不要用 affect on：affect 直接接宾语。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '高频动词', '易混淆词汇'],
    tags: ['易混', '高频'], status: 'new'
  },
  {
    id: 'w-effect', word: 'effect', phonetic: '/ɪˈfekt/', pos: 'n. / v.',
    meaning: '影响；效果；作用；（正式）实现', definition: 'a change that is produced by an action or cause; to make something happen',
    senses: [{ zh: 'n. 影响、结果', en: 'a result or change caused by something' }, { zh: 'n. 效果、作用', en: 'the state of being active or working' }, { zh: 'v. 实现、促成（正式）', en: 'to bring about a change' }],
    synonyms: ['result', 'impact', 'consequence', 'influence'], antonyms: ['cause', 'origin'],
    root: 'ex-（出）+ facere（做）→「做出来的结果」',
    derivatives: ['effective adj. 有效的', 'effectively adv. 有效地；实际上', 'effectiveness n. 有效性'],
    collocations: ['have an effect on', 'take effect', 'in effect', 'side effect', 'to no effect'],
    examples: [
      { en: 'The medicine had an immediate effect on the pain.', zh: '这种药对疼痛立刻起了作用。' },
      { en: 'The new regulations take effect next month.', zh: '新规定下个月生效。' },
      { en: 'The manager effected several changes in the department.', zh: '经理在部门内促成了几项变革。' }
    ],
    errors: ['effect 作“影响”讲是名词，不能说 It effects me；应说 It affects me。', 'have an effect on 不要写成 have effect on（可加 an）或 affect on。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '易混淆词汇', '高频固定搭配'],
    tags: ['易混', '核心'], status: 'new'
  },
  {
    id: 'w-adapt', word: 'adapt', phonetic: '/əˈdæpt/', pos: 'v.',
    meaning: '适应；改编；改造', definition: 'to change your behavior or something else to suit new conditions',
    senses: [{ zh: '适应（环境）', en: 'to adjust to new conditions' }, { zh: '改编（作品）', en: 'to change a book or play for film etc.' }, { zh: '改造（以适应用途）', en: 'to modify something for a new purpose' }],
    synonyms: ['adjust', 'modify', 'acclimatize', 'convert'], antonyms: ['resist', 'stagnate'],
    root: 'ad-（向）+ aptare（使适合）← aptus「适合的」',
    derivatives: ['adaptation n. 适应；改编', 'adaptable adj. 适应性强的', 'adaptive adj. 适应性的'],
    collocations: ['adapt to', 'adapt sth for', 'be adapted from', 'adapt quickly to change'],
    examples: [
      { en: 'It took her a few months to adapt to life in a new country.', zh: '她花了几个月才适应新国家的生活。' },
      { en: 'The novel was adapted for television last year.', zh: '这部小说去年被改编成电视剧。' },
      { en: 'The building has been adapted for wheelchair access.', zh: '这栋建筑已改造为可供轮椅通行。' }
    ],
    errors: ['adapt to 中的 to 是介词，后接名词或动名词：adapt to living abroad。', 'adapt 与 adopt 形近义远：adapt 适应/改编，adopt 采纳/收养。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '高频动词', '易混淆词汇', '高频固定搭配'],
    tags: ['易混', '搭配重点'], status: 'new'
  },
  {
    id: 'w-adopt', word: 'adopt', phonetic: '/əˈdɒpt/ (BrE) /əˈdɑːpt/ (AmE)', pos: 'v.',
    meaning: '采纳；采用；收养', definition: 'to start using a particular method or idea; to take a child into your family legally',
    senses: [{ zh: '采纳（方法/政策）', en: 'to start using an approach or rule' }, { zh: '收养', en: 'to legally take a child as your own' }, { zh: '采取（态度）', en: 'to choose a particular attitude' }],
    synonyms: ['embrace', 'accept', 'take up', 'assume'], antonyms: ['reject', 'abandon', 'discard'],
    root: 'ad-（向）+ optare（选择）→「选定」',
    derivatives: ['adoption n. 采纳；收养', 'adoptive adj. 收养的；采用的', 'adopted adj. 被收养的'],
    collocations: ['adopt a policy', 'adopt an approach', 'adopt a child', 'widely adopted'],
    examples: [
      { en: 'The company adopted a four-day workweek last year.', zh: '该公司去年采用了每周四天工作制。' },
      { en: 'We need to adopt a more flexible approach.', zh: '我们需要采取更灵活的方法。' },
      { en: 'They adopted a child from overseas.', zh: '他们从海外收养了一个孩子。' }
    ],
    errors: ['adopt 是及物动词，直接接宾语：adopt a method，不加 to。', '注意与 adapt 区分：adopt a policy（采纳政策）/ adapt to a policy（适应政策）。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '雅思核心词汇', '高频动词', '易混淆词汇'],
    tags: ['易混'], status: 'new'
  },
  {
    id: 'w-principle', word: 'principle', phonetic: '/ˈprɪnsəpl/', pos: 'n.',
    meaning: '原则；原理；道德准则', definition: 'a basic rule or belief that guides behavior or explains how something works',
    senses: [{ zh: '道德原则', en: 'a moral rule guiding behavior' }, { zh: '原理、法则', en: 'a basic scientific or logical law' }, { zh: 'in principle 原则上', en: 'in theory, if not in practice' }],
    synonyms: ['rule', 'doctrine', 'standard', 'law'], antonyms: ['exception', 'practice'],
    root: 'princeps「第一的、首要的」← primus（第一）+ capere（拿）',
    derivatives: ['principled adj. 有原则的', 'unprincipled adj. 无原则的'],
    collocations: ['in principle', 'on principle', 'a matter of principle', 'the principle of'],
    examples: [
      { en: 'She refused the offer on principle, even though she needed the money.', zh: '尽管需要钱，她还是出于原则拒绝了这份提议。' },
      { en: 'The machine works on a very simple principle.', zh: '这台机器的工作原理非常简单。' },
      { en: 'In principle, the scheme should benefit everyone.', zh: '原则上，这个方案应该让所有人受益。' }
    ],
    errors: ['principle 是名词，principal 可作形容词“主要的”或名词“校长/本金”。', 'in principle 表示“原则上”，in principal 是错误搭配。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '学术英语', '易混淆词汇'],
    tags: ['易混', '拼写重点'], status: 'new'
  },
  {
    id: 'w-principal', word: 'principal', phonetic: '/ˈprɪnsəpl/', pos: 'adj. / n.',
    meaning: '主要的；校长；本金；委托人', definition: 'most important; the head of a school; the original sum of money invested',
    senses: [{ zh: 'adj. 主要的', en: 'most important or significant' }, { zh: 'n. 校长', en: 'the head of a school' }, { zh: 'n. 本金', en: 'the original amount of money' }],
    synonyms: ['main', 'chief', 'primary', 'leading'], antonyms: ['minor', 'secondary', 'subordinate'],
    root: '与 principle 同源，均来自 princeps「第一的」',
    derivatives: ['principally adv. 主要地', 'principality n. 公国'],
    collocations: ['the principal reason', 'principal investigator', 'school principal', 'principal and interest'],
    examples: [
      { en: 'Tourism is the principal source of income for the island.', zh: '旅游业是该岛的主要收入来源。' },
      { en: 'The principal announced that classes would start an hour later.', zh: '校长宣布课程将推迟一小时开始。' },
      { en: 'You pay interest first, then the principal.', zh: '你先付利息，然后再还本金。' }
    ],
    errors: ['principal 作形容词是“主要的”，principle 只能作名词“原则”。', '美式英语中校长常用 principal，英式英语中常用 head teacher。'],
    difficulty: '进阶', category: ['六级词汇', '考研英语', '易混淆词汇', '高频形容词'],
    tags: ['易混', '拼写重点'], status: 'new'
  },
  {
    id: 'w-comprehensive', word: 'comprehensive', phonetic: '/ˌkɒmprɪˈhensɪv/ (BrE) /ˌkɑːmprɪˈhensɪv/ (AmE)', pos: 'adj.',
    meaning: '全面的；综合的；理解力强的', definition: 'including everything that is necessary; complete in scope',
    senses: [{ zh: '内容全面的', en: 'covering all aspects' }, { zh: '（保险）综合的', en: 'covering many risks' }, { zh: '（英）综合中学的', en: 'a type of secondary school in the UK' }],
    synonyms: ['complete', 'thorough', 'all-inclusive', 'extensive'], antonyms: ['partial', 'limited', 'selective'],
    root: 'com-（一起）+ prehendere（抓住）→「全部抓住」',
    derivatives: ['comprehensively adv. 全面地', 'comprehensiveness n. 全面性', 'comprehend v. 理解'],
    collocations: ['a comprehensive review', 'comprehensive insurance', 'comprehensive coverage', 'a comprehensive understanding of'],
    examples: [
      { en: 'The report offers a comprehensive review of the evidence.', zh: '该报告对证据进行了全面综述。' },
      { en: 'Our insurance policy provides comprehensive cover.', zh: '我们的保险单提供综合保障。' },
      { en: 'A comprehensive understanding of the topic takes years.', zh: '全面理解这个主题需要数年时间。' }
    ],
    errors: ['comprehensive 是“全面的”，comprehensible 是“可理解的”，不要混用。', '拼写中间是 -hens-，不是 -hensive 之外的 comprehensative。'],
    difficulty: '高阶', category: ['考研英语', '雅思核心词汇', '托福核心词汇', '学术英语', '高频形容词'],
    tags: ['学术写作', '易混'], status: 'new'
  },
  {
    id: 'w-ambiguous', word: 'ambiguous', phonetic: '/æmˈbɪɡjuəs/', pos: 'adj.',
    meaning: '模棱两可的；含糊不清的', definition: 'having more than one possible meaning, and therefore unclear',
    senses: [{ zh: '（语言）有歧义的', en: 'open to more than one interpretation' }, { zh: '（态度）不明朗的', en: 'not clearly stated or decided' }],
    synonyms: ['vague', 'equivocal', 'unclear', 'imprecise'], antonyms: ['clear', 'unambiguous', 'explicit'],
    root: 'ambi-（两者）+ agere（驱动）→「朝两个方向推」',
    derivatives: ['ambiguity n. 歧义；含糊', 'unambiguously adv. 明确地'],
    collocations: ['an ambiguous statement', 'deliberately ambiguous', 'ambiguous results', 'leave sth ambiguous'],
    examples: [
      { en: 'The wording of the contract is ambiguous and could be read two ways.', zh: '合同的措辞含糊，可以有两种解读。' },
      { en: 'The study produced ambiguous results.', zh: '这项研究得出了不明确的结果。' },
      { en: 'His silence was ambiguous: it could mean agreement or disapproval.', zh: '他的沉默含义不明：可能表示同意，也可能表示反对。' }
    ],
    errors: ['ambiguous 指“有多种解释”，ambivalent 指“（对某事物）矛盾的心理”，不可互换。', 'unambiguous 是常用反义词，拼写不要漏掉 -gu-。'],
    difficulty: '高阶', category: ['考研英语', '雅思核心词汇', '托福核心词汇', '学术英语', '高频形容词'],
    tags: ['学术', '易混'], status: 'new'
  },
  {
    id: 'w-inevitable', word: 'inevitable', phonetic: '/ɪnˈevɪtəbl/', pos: 'adj.',
    meaning: '不可避免的；必然发生的', definition: 'certain to happen and impossible to avoid',
    senses: [{ zh: '不可避免的', en: 'impossible to avoid' }, { zh: '意料之中的', en: 'expected and not surprising' }],
    synonyms: ['unavoidable', 'inescapable', 'certain', 'destined'], antonyms: ['avoidable', 'uncertain', 'preventable'],
    root: 'in-（不）+ evitare（避免）→「无法避免的」',
    derivatives: ['inevitably adv. 不可避免地', 'inevitability n. 必然性'],
    collocations: ['it is inevitable that', 'an inevitable consequence', 'accept the inevitable', 'seem inevitable'],
    examples: [
      { en: 'Some level of risk is inevitable in any investment.', zh: '任何投资都存在一定程度的风险，这是不可避免的。' },
      { en: 'It was inevitable that the two companies would eventually compete.', zh: '这两家公司最终会竞争，这是不可避免的。' },
      { en: 'Aging is an inevitable part of life.', zh: '衰老是人生不可避免的一部分。' }
    ],
    errors: ['inevitable 表示“必然发生”，不表示“必要”；不要与 necessary 混用。', 'It is inevitable that... 从句用陈述语气，不用 should。'],
    difficulty: '高阶', category: ['考研英语', '雅思核心词汇', '托福核心词汇', '学术英语', '高频形容词'],
    tags: ['学术'], status: 'new'
  },
  {
    id: 'w-significantly', word: 'significantly', phonetic: '/sɪɡˈnɪfɪkəntli/', pos: 'adv.',
    meaning: '显著地；意味深长地', definition: 'in a way that is large or important enough to be noticed',
    senses: [{ zh: '显著地（程度）', en: 'to a noticeable or measurable degree' }, { zh: '意味深长地', en: 'in a way that suggests meaning' }],
    synonyms: ['considerably', 'substantially', 'markedly', 'notably'], antonyms: ['slightly', 'marginally', 'insignificantly'],
    root: '同 significant：signum + facere',
    derivatives: ['significant adj. 显著的', 'significance n. 重要性'],
    collocations: ['significantly higher', 'significantly improve', 'differ significantly', 'significantly reduce'],
    examples: [
      { en: 'Scores improved significantly after the new teaching method was introduced.', zh: '引入新教学法后，成绩显著提高。' },
      { en: 'Women are significantly more likely to report the side effect.', zh: '女性报告这种副作用可能性显著更高。' },
      { en: 'He paused significantly before answering.', zh: '他在回答前意味深长地停顿了一下。' }
    ],
    errors: ['修饰比较级时用 significantly higher，不用 more significantly higher。', '口语中“重要地”更常说 importantly，significantly 多用于数据与程度。'],
    difficulty: '进阶', category: ['考研英语', '雅思核心词汇', '学术英语', '高频副词'],
    tags: ['学术写作', '数据描述'], status: 'new'
  },
  {
    id: 'w-nevertheless', word: 'nevertheless', phonetic: '/ˌnevəðəˈles/', pos: 'adv.',
    meaning: '然而；尽管如此', definition: 'despite what has just been said; however',
    senses: [{ zh: '然而（转折）', en: 'in spite of that' }],
    synonyms: ['nonetheless', 'however', 'even so', 'still'], antonyms: ['therefore', 'consequently'],
    root: 'never + the + less「一点也不少」→「尽管如此」',
    derivatives: ['nonetheless adv. 尽管如此（同义，更常见于美式）'],
    collocations: ['nevertheless, ...', 'but nevertheless', 'and yet nevertheless'],
    examples: [
      { en: 'The evidence is limited; nevertheless, it points in a consistent direction.', zh: '证据有限；尽管如此，它指向一个一致的方向。' },
      { en: 'She was exhausted; nevertheless, she finished the race.', zh: '她筋疲力尽，尽管如此，她还是跑完了全程。' },
      { en: 'The results are preliminary and nevertheless encouraging.', zh: '结果仍是初步的，但依然令人鼓舞。' }
    ],
    errors: ['nevertheless 是副词，不能像连词 but 一样连接两个句子：不能说 A nevertheless B，应用分号或句号。', '不要与 moreover（此外）混淆，二者逻辑方向相反。'],
    difficulty: '高阶', category: ['考研英语', '雅思核心词汇', '托福核心词汇', '学术英语', '高频副词'],
    tags: ['学术写作', '连接词'], status: 'new'
  },
  {
    id: 'w-approximately', word: 'approximately', phonetic: '/əˈprɒksɪmətli/ (BrE) /əˈprɑːksɪmətli/ (AmE)', pos: 'adv.',
    meaning: '大约；大概', definition: 'used to show that a number or amount is not exact',
    senses: [{ zh: '数量上大约', en: 'close to a particular number' }],
    synonyms: ['about', 'roughly', 'around', 'circa'], antonyms: ['exactly', 'precisely'],
    root: 'ad-（向）+ proximus（最近的）→「接近」',
    derivatives: ['approximate adj. 大约的', 'approximation n. 近似值'],
    collocations: ['approximately 30 percent', 'approximately equal to', 'approximately half'],
    examples: [
      { en: 'The journey takes approximately two hours by train.', zh: '乘火车这段旅程大约需要两小时。' },
      { en: 'Approximately 60 percent of participants completed the survey.', zh: '大约 60% 的参与者完成了调查。' },
      { en: 'The two values are approximately equal.', zh: '这两个数值大致相等。' }
    ],
    errors: ['approximately 修饰具体数字，不修饰形容词：不说 approximately important。', '学术写作中比 about 更正式，但不要与 exactly 连用。'],
    difficulty: '进阶', category: ['考研英语', '雅思核心词汇', '学术英语', '高频副词'],
    tags: ['学术写作', '数据描述'], status: 'new'
  },
  {
    id: 'w-eventually', word: 'eventually', phonetic: '/ɪˈventʃuəli/', pos: 'adv.',
    meaning: '最终；终于', definition: 'in the end, especially after a long time or many difficulties',
    senses: [{ zh: '经过一段时间后最终', en: 'finally, after a long time' }],
    synonyms: ['finally', 'ultimately', 'in the end', 'at last'], antonyms: ['initially', 'immediately'],
    root: 'event「事件」+ -ual + -ly →「在事件发展之后」',
    derivatives: ['eventual adj. 最终的', 'eventuality n. 可能发生的事'],
    collocations: ['eventually become', 'eventually lead to', 'eventually give up'],
    examples: [
      { en: 'After months of searching, they eventually found a flat they could afford.', zh: '找了几个月后，他们终于找到了一套负担得起的公寓。' },
      { en: 'The company eventually agreed to the union’s demands.', zh: '公司最终同意了工会的要求。' },
      { en: 'Excessive stress can eventually lead to serious health problems.', zh: '过度压力最终可能导致严重健康问题。' }
    ],
    errors: ['eventually 表示“最终”，不是“可能”；不要与 possibly 混淆。', '不要用于表达“最后一点”（论点），那用 finally 或 lastly。'],
    difficulty: '进阶', category: ['四级词汇', '六级词汇', '雅思核心词汇', '高频副词'],
    tags: ['易混'], status: 'new'
  }
];

const SEED_PHRASES = [
  {
    id: 'p-commit-crime', phrase: 'commit a crime', zh: '犯罪', word: 'commit',
    structure: 'commit + 名词（犯罪类）', prep: '无介词',
    scene: '法律、新闻、正式叙述', example: 'He was arrested for committing a crime he did not remember.', exampleZh: '他因一项自己都不记得的罪行被捕。',
    errors: '不说 do a crime；commit 后直接接犯罪类型，如 commit fraud / murder / theft。',
    cloze: 'A young person who is pressured to _____ may not understand the consequences.',
    category: '高频固定搭配'
  },
  {
    id: 'p-commit-oneself', phrase: 'commit oneself to', zh: '致力于；承诺做', word: 'commit',
    structure: 'commit oneself to + 名词/动名词', prep: 'to 为介词',
    scene: '正式承诺、目标宣言', example: 'The government has committed itself to cutting emissions.', exampleZh: '政府已承诺削减排放。',
    errors: 'to 后接动名词：committed to reducing，不接 reduce。',
    cloze: 'To _____ a cause requires real courage.',
    category: '高频固定搭配'
  },
  {
    id: 'p-be-committed', phrase: 'be committed to', zh: '致力于；对……尽心尽力', word: 'commit',
    structure: 'be committed to + 名词/动名词', prep: 'to 为介词',
    scene: '职业描述、组织价值观', example: 'We are committed to providing equal opportunities for all.', exampleZh: '我们致力于为所有人提供平等机会。',
    errors: '不要把 to 当作不定式符号；be committed to do 是常见错误。',
    cloze: 'We expect every employee to _____ the highest standards.',
    category: '高频固定搭配'
  },
  {
    id: 'p-assume-responsibility', phrase: 'assume responsibility for', zh: '对……承担责任', word: 'assume',
    structure: 'assume responsibility for + 名词/动名词', prep: 'for',
    scene: '管理、事故说明、正式声明', example: 'The company assumed responsibility for the leak.', exampleZh: '公司对泄漏事件承担了责任。',
    errors: '不说 assume responsibility of；take responsibility for 更口语。',
    cloze: 'No one was willing to _____ the accident.',
    category: '高频固定搭配'
  },
  {
    id: 'p-make-assumption', phrase: 'make an assumption', zh: '作出假设', word: 'assume',
    structure: 'make + 冠词 + assumption (about)', prep: 'about',
    scene: '学术讨论、逻辑分析', example: 'The argument rests on a questionable assumption about human nature.', exampleZh: '这个论证建立在一个关于人性的可疑假设之上。',
    errors: 'assumption 与 make 搭配，不说 do an assumption。',
    cloze: 'Try not to _____ about people you have just met.',
    category: '高频固定搭配'
  },
  {
    id: 'p-indicate-that', phrase: 'indicate that', zh: '表明……', word: 'indicate',
    structure: 'indicate + that 从句', prep: '无',
    scene: '研究报告、数据分析', example: 'The data indicate that the trend is slowing.', exampleZh: '数据表明这一趋势正在放缓。',
    errors: 'data 作复数时用 indicate；口语中 data 也常作不可数，但学术写作宜统一。',
    cloze: 'The latest figures _____ the economy is recovering.',
    category: '高频固定搭配'
  },
  {
    id: 'p-demonstrate-ability', phrase: 'demonstrate the ability to', zh: '展现出……的能力', word: 'demonstrate',
    structure: 'demonstrate the ability to + 动词原形', prep: 'to 为不定式',
    scene: '求职、评估、推荐信', example: 'Candidates must demonstrate the ability to work under pressure.', exampleZh: '候选人必须展现出在压力下工作的能力。',
    errors: 'ability 后接不定式，不接动名词：the ability to work。',
    cloze: 'Applicants must _____ work independently.',
    category: '高频固定搭配'
  },
  {
    id: 'p-acquire-knowledge', phrase: 'acquire knowledge', zh: '获取知识', word: 'acquire',
    structure: 'acquire + knowledge/skills', prep: '无',
    scene: '教育、学习科学', example: 'Students acquire knowledge most effectively when they use it.', exampleZh: '学生在运用知识时学习效果最好。',
    errors: '不说 learn knowledge；learn 的宾语多为技能、事实或课程。',
    cloze: 'Children _____ by asking questions and testing ideas.',
    category: '高频固定搭配'
  },
  {
    id: 'p-obtain-permission', phrase: 'obtain permission', zh: '获得许可', word: 'obtain',
    structure: 'obtain permission (from sb) to do sth', prep: 'from / to',
    scene: '行政、出版、法律', example: 'You must obtain permission from the author before quoting extensively.', exampleZh: '大量引用前必须获得作者许可。',
    errors: 'permission 不可数，不说 obtain a permission。',
    cloze: 'You must _____ from the landowner before camping here.',
    category: '高频固定搭配'
  },
  {
    id: 'p-maintain-balance', phrase: 'maintain a balance', zh: '保持平衡', word: 'maintain',
    structure: 'maintain a balance between A and B', prep: 'between',
    scene: '生活方式、资源管理', example: 'It is hard to maintain a balance between work and family.', exampleZh: '很难在工作和家庭之间保持平衡。',
    errors: '不说 keep a balance between 虽可理解，但 maintain 更正式、更强调持续。',
    cloze: 'It can be difficult to _____ between study and rest.',
    category: '高频固定搭配'
  },
  {
    id: 'p-achieve-goal', phrase: 'achieve a goal', zh: '实现目标', word: 'achieve',
    structure: 'achieve + goal/objective/success', prep: '无',
    scene: '职业规划、项目管理', example: 'She achieved her goal of studying abroad.', exampleZh: '她实现了出国留学的目标。',
    errors: '不说 reach a goal 虽可接受，但 achieve 更强调付出努力后达成。',
    cloze: 'Breaking a large task into steps helps you _____.',
    category: '高频固定搭配'
  },
  {
    id: 'p-take-approach', phrase: 'take an approach to', zh: '采取……的方法', word: 'approach',
    structure: 'take an approach to + 名词/动名词', prep: 'to',
    scene: '方法论、项目方案', example: 'We took a data-driven approach to the problem.', exampleZh: '我们对这个问题采取了数据驱动的方法。',
    errors: 'approach 后接 to，不接 of 或 for。',
    cloze: 'We decided to _____ the problem from a different angle.',
    category: '高频固定搭配'
  },
  {
    id: 'p-consider-doing', phrase: 'consider doing sth', zh: '考虑做某事', word: 'consider',
    structure: 'consider + 动名词', prep: '无',
    scene: '决策、建议', example: 'Have you considered applying for the scholarship?', exampleZh: '你考虑过申请这项奖学金吗？',
    errors: 'consider 后不接不定式：consider to apply 是错误结构。',
    category: '高频固定搭配'
  },
  {
    id: 'p-determine-whether', phrase: 'determine whether', zh: '确定是否……', word: 'determine',
    structure: 'determine whether/if + 从句', prep: '无',
    scene: '研究、调查、决策', example: 'The test will determine whether you need further treatment.', exampleZh: '这项检查将确定你是否需要进一步治疗。',
    errors: 'whether 从句用陈述语序，不用疑问语序。',
    cloze: 'A blood test will _____ you are immune.',
    category: '高频固定搭配'
  },
  {
    id: 'p-establish-relationship', phrase: 'establish a relationship', zh: '建立关系', word: 'establish',
    structure: 'establish a relationship with sb', prep: 'with',
    scene: '商务、学术合作', example: 'The two universities established a formal relationship in 2015.', exampleZh: '两所大学于 2015 年建立了正式合作关系。',
    errors: '不说 establish a relationship to sb；介词用 with。',
    cloze: 'The school hopes to _____ with local businesses.',
    category: '高频固定搭配'
  },
  {
    id: 'p-evaluate-performance', phrase: 'evaluate performance', zh: '评估表现', word: 'evaluate',
    structure: 'evaluate + performance/effectiveness', prep: '无',
    scene: '人力资源、教育评价', example: 'Managers evaluate performance twice a year.', exampleZh: '经理每年评估两次绩效。',
    errors: 'evaluate 是及物动词，不说 evaluate on performance。',
    cloze: 'Managers _____ against clear criteria twice a year.',
    category: '高频固定搭配'
  },
  {
    id: 'p-require-sb-to', phrase: 'require sb to do sth', zh: '要求某人做某事', word: 'require',
    structure: 'require + 宾语 + to do', prep: '无',
    scene: '规章、合同、教学要求', example: 'The regulations require all visitors to sign in.', exampleZh: '规定要求所有访客登记。',
    errors: '被动式为 be required to do，不要写成 be required doing。',
    category: '高频固定搭配'
  },
  {
    id: 'p-provide-with', phrase: 'provide sb with sth', zh: '为某人提供某物', word: 'provide',
    structure: 'provide + sb + with + sth', prep: 'with',
    scene: '服务、商务、学术', example: 'The course provides students with practical experience.', exampleZh: '这门课程为学生提供实践经验。',
    errors: '不说 provide sb sth；也可用 provide sth for sb。',
    category: '高频固定搭配'
  },
  {
    id: 'p-reduce-risk', phrase: 'reduce the risk of', zh: '降低……的风险', word: 'reduce',
    structure: 'reduce the risk of + 名词/动名词', prep: 'of',
    scene: '健康、安全、金融', example: 'Wearing a helmet reduces the risk of head injury.', exampleZh: '戴头盔能降低头部受伤的风险。',
    errors: 'risk 后可接 of doing，不接 to do。',
    cloze: 'Regular exercise can _____ heart disease.',
    category: '高频固定搭配'
  },
  {
    id: 'p-increase-awareness', phrase: 'increase awareness of', zh: '提高对……的认识', word: 'increase',
    structure: 'increase awareness of + 名词', prep: 'of',
    scene: '公益、健康传播', example: 'The campaign increased awareness of the disease.', exampleZh: '这项活动提高了人们对这种疾病的认识。',
    errors: 'awareness 不可数，不说 increase an awareness。',
    cloze: 'The campaign aims to _____ mental health issues.',
    category: '高频固定搭配'
  },
  {
    id: 'p-adapt-to', phrase: 'adapt to', zh: '适应……', word: 'adapt',
    structure: 'adapt to + 名词/动名词', prep: 'to',
    scene: '跨文化、环境变化', example: 'Children adapt to new environments quickly.', exampleZh: '儿童能很快适应新环境。',
    errors: 'to 是介词，后接动名词：adapt to living，不接 live。',
    cloze: 'It takes time to _____ a new culture.',
    category: '高频固定搭配'
  },
  {
    id: 'p-adopt-policy', phrase: 'adopt a policy', zh: '采纳一项政策', word: 'adopt',
    structure: 'adopt + policy/measure/approach', prep: '无',
    scene: '政府、组织治理', example: 'The council adopted a policy banning single-use plastics.', exampleZh: '议会通过了一项禁止一次性塑料的政策。',
    errors: 'adopt 不是 adapt；adopt a policy 是“采纳”，adapt a policy 是“调整”。',
    cloze: 'The board voted to _____ banning single-use plastics.',
    category: '高频固定搭配'
  },
  {
    id: 'p-in-principle', phrase: 'in principle', zh: '原则上；理论上', word: 'principle',
    structure: '介词短语，作状语', prep: 'in',
    scene: '讨论、谈判、学术', example: 'In principle, the two systems are compatible.', exampleZh: '原则上，这两个系统是兼容的。',
    errors: '不要写作 in principal；principal 作名词指校长或本金。',
    cloze: '_____, the proposal is acceptable.',
    category: '高频固定搭配'
  },
  {
    id: 'p-have-effect', phrase: 'have an effect on', zh: '对……产生影响', word: 'effect',
    structure: 'have an effect on + 名词', prep: 'on',
    scene: '学术写作、因果分析', example: 'Noise has a negative effect on concentration.', exampleZh: '噪音对注意力有负面影响。',
    errors: 'effect 是名词；动词用 affect，不说 effect on sb。',
    cloze: 'Loud music can _____ your ability to concentrate.',
    category: '高频固定搭配'
  }
];

const SEED_GROUPS = [
  {
    id: 'g-important',
    title: 'important / significant / essential / crucial / vital',
    core: '五个词都指向“重要”，但“重要”的来源不同：影响大、数量显著、不可或缺、决定成败、维系生命。',
    note: '选择时先问自己：我想强调“影响大”“数量显著”“必不可少”还是“决定结果”？中文里的“重要”不能直接对应其中一个词。',
    members: [
      {
        word: 'important', core: '一般意义上的“重要”', focus: '影响大、值得重视', degree: '中等', formality: '中性，最通用',
        context: '日常与正式皆可；修饰事物、决定、人物', emotion: '中性',
        collocations: 'an important role / factor / decision', example: 'This is an important decision for the whole team.', exampleZh: '这对整个团队来说是一个重要决定。',
        swap: '多数语境可与 significant 互换，但 significant 往往暗示“可观察、可衡量”。'
      },
      {
        word: 'significant', core: '重要且“显著”', focus: '数量、变化、差异大到值得注意；统计显著', degree: '中上', formality: '正式，学术与新闻常用',
        context: '数据、趋势、差异、发现', emotion: '中性偏客观',
        collocations: 'a significant increase / difference / impact', example: 'The study found a significant difference between the two groups.', exampleZh: '研究发现两组之间存在显著差异。',
        swap: '不能与 essential 互换；significant 不表示“必需”。'
      },
      {
        word: 'essential', core: '绝对必需', focus: '缺少就无法成立或运作', degree: '高', formality: '中性偏正式',
        context: '条件、要素、生存所需', emotion: '中性',
        collocations: 'be essential to/for, an essential part of', example: 'Trust is essential to any long-term partnership.', exampleZh: '信任对任何长期合作都必不可少。',
        swap: '与 vital 接近；强调“不可缺”时两者常可换，但 essential 更常指事物本身的必要属性。'
      },
      {
        word: 'crucial', core: '决定成败的关键', focus: '对结果起决定性作用', degree: '很高', formality: '中性偏正式',
        context: '关键时刻、转折点、成败因素', emotion: '略带紧张感',
        collocations: 'play a crucial role in, at a crucial moment', example: 'The next 48 hours will be crucial for the rescue operation.', exampleZh: '接下来 48 小时对救援行动至关重要。',
        swap: '不宜泛泛替换 important；crucial 含有“决定结果”的强度。'
      },
      {
        word: 'vital', core: '生命攸关的必需', focus: '维持生命或系统运转所必需', degree: '最高', formality: '中性偏正式',
        context: '健康、器官、系统运作、关键支持', emotion: '强烈',
        collocations: 'vital organs, be vital to/for, play a vital role', example: 'Clean water is vital to public health.', exampleZh: '清洁水源对公共健康至关重要。',
        swap: '与 essential 常可换；vital 更强调“没有它系统就会失效/死亡”。'
      }
    ],
    exercises: [
      {
        type: 'choice', sentence: 'The new evidence was ___ to the prosecution’s case: without it, the charges would have been dropped.',
        zh: '新证据对控方的案子至关重要：没有它，指控就会被撤销。',
        options: ['important', 'significant', 'essential', 'crucial'], answer: 3,
        explanation: '“没有它指控就撤销”说明该证据决定案件成败，crucial（决定性的）最贴合。essential 表示“必不可少”，也能勉强成立，但 crucial 更突出“决定结果”这一层。'
      },
      {
        type: 'choice', sentence: 'There has been a ___ improvement in air quality since the factory closed—PM2.5 levels have fallen by 40%.',
        zh: '工厂关闭后空气质量有了显著改善——PM2.5 下降了 40%。',
        options: ['vital', 'significant', 'essential', 'crucial'], answer: 1,
        explanation: '40% 的下降是可测量的“显著变化”，significant 最适合。vital/essential 表示“必需”，crucial 表示“决定性”，都不用于描述变化幅度。'
      },
      {
        type: 'choice', sentence: 'For a balanced diet, variety is ___: no single food provides all the nutrients you need.',
        zh: '就均衡饮食而言，多样化是必不可少的：没有一种食物能提供你所需的全部营养。',
        options: ['essential', 'significant', 'important', 'famous'], answer: 0,
        explanation: '“没有一种食物能提供全部营养”直接说明 variety 不可或缺，essential 最准确；important 语气太弱，significant 不表示必需。'
      },
      {
        type: 'swap', a: 'important', b: 'significant', sentence: 'Cost was an important / significant factor in the decision.',
        answer: true,
        explanation: '此处两者都可，意思接近；但 significant 更强调“影响可被观察到”，且更正式。互换后语体略变，不算错。'
      },
      {
        type: 'swap', a: 'important', b: 'essential', sentence: 'Water is important / essential for life.',
        answer: false,
        explanation: '语法上都成立，但语义强度不同：essential 表示“没有水就没有生命”，important 只表示“很重要”。在科学陈述中应选 essential。'
      },
      {
        type: 'zhchoice', sentence: '这家初创公司获得了___的投资：一轮 2 亿美元的融资，使它得以扩展海外市场。',
        options: ['important', 'significant', 'essential', 'crucial'], answer: 1,
        explanation: '“2 亿美元”是可衡量的较大数额，强调规模显著，用 significant。important 太泛；essential/crucial 表示“必需/决定性”，不描述投资额。'
      },
    ]
  },
  {
    id: 'g-assume',
    title: 'assume / presume / suppose',
    core: '三者都涉及“认为某事为真”，差别在于证据强度与语体：assume 常无充分依据，presume 有合理依据或法律推定，suppose 最口语化。',
    note: '写作中若想表达“未经证实的假定”，用 assume；若表达“根据常理推断”，用 presume；日常口语“我猜”用 suppose。',
    members: [
      {
        word: 'assume', core: '未经证实地假定', focus: '把某事当作既定前提，可能没有证据', degree: '中等', formality: '中性偏正式',
        context: '论证、计划、日常判断', emotion: '中性',
        collocations: 'assume that, assume responsibility', example: 'We cannot assume that the data are accurate.', exampleZh: '我们不能假定这些数据是准确的。',
        swap: '与 presume 有时可换，但 assume 更强调“缺少证据”。'
      },
      {
        word: 'presume', core: '有依据地推定', focus: '基于概率、常识或法律的合理推断', degree: '较高', formality: '正式',
        context: '法律、礼貌推断、逻辑论证', emotion: '中性偏审慎',
        collocations: 'be presumed innocent, I presume', example: 'A person is presumed innocent until proven guilty.', exampleZh: '在被证明有罪之前，一个人应被推定无罪。',
        swap: '在法律语境中不能换成 assume；presume 的推定具有规范性。'
      },
      {
        word: 'suppose', core: '日常“猜想”', focus: '不确定的猜测；也用于 be supposed to', degree: '低', formality: '口语',
        context: '日常对话、非正式写作', emotion: '随意',
        collocations: 'I suppose so, be supposed to', example: 'I suppose he’ll be late again.', exampleZh: '我猜他又要迟到了。',
        swap: '正式学术写作中少用 suppose 表“假定”，多用 assume。'
      }
    ],
    exercises: [
      {
        type: 'choice', sentence: 'The law ___ that a person is innocent until proven guilty.',
        zh: '法律规定，一个人在被证明有罪之前应被推定无罪。',
        options: ['assumes', 'presumes', 'supposes', 'consumes'], answer: 1,
        explanation: '这是法律上的“无罪推定”，固定表达为 be presumed innocent；presume 表示基于法律或常理的推定。'
      },
      {
        type: 'choice', sentence: 'Don’t ___ that everyone shares your values—ask them.',
        zh: '不要假定每个人都和你有相同的价值观——问问他们。',
        options: ['presume', 'assume', 'suppose', 'prove'], answer: 1,
        explanation: '“没有询问就当作如此”正是 assume 的核心：未经证实地假定。presume 暗示有依据，不合此处“不要想当然”的批评语气。'
      },
      {
        type: 'choice', sentence: 'You’re Dr. Chen, I ___?',
        zh: '您是陈博士吧，我想？',
        options: ['assume', 'presume', 'suppose', 'demand'], answer: 1,
        explanation: 'I presume? 是礼貌的推断用语，表示“我想/我猜”，带有基于现有信息的合理推测。'
      },
      {
        type: 'swap', a: 'assume', b: 'presume', sentence: 'I assume / presume you’ve read the report.',
        answer: true,
        explanation: '口语中两者都可表示“我想”，但 presume 更正式、把握略大；互换不会造成严重误解。'
      },
      {
        type: 'zhchoice', sentence: '证据不足时，警方不能___任何人有罪；他们必须先收集事实。',
        options: ['assume', 'presume', 'suppose', 'prove'], answer: 0,
        explanation: '“没有证据就当作如此”是未经证实的假定，用 assume。presume 暗示有合理依据；prove 是“证明”，与“不能”搭配不合逻辑。'
      },
    ]
  },
  {
    id: 'g-indicate',
    title: 'indicate / demonstrate / show',
    core: '三者都能表示“表明”，但证据强度递增：indicate 是迹象指向，demonstrate 是用证据证明，show 最通用。',
    note: '学术写作中，数据“表明”通常用 indicate 或 suggest，避免用 prove；实验“证明”才用 demonstrate。',
    members: [
      {
        word: 'indicate', core: '迹象或数据指向', focus: '不直接证明，只给出信号', degree: '中', formality: '正式',
        context: '研究结果、仪表、间接迹象', emotion: '客观',
        collocations: 'indicate that, early indications suggest', example: 'The results indicate a strong correlation.', exampleZh: '结果表明存在强相关性。',
        swap: '可与 suggest 互换；不宜与 prove 互换。'
      },
      {
        word: 'demonstrate', core: '用证据或演示证明', focus: '清楚地展示机制、效果或能力', degree: '高', formality: '正式',
        context: '实验、教学演示、能力展示', emotion: '客观、强调证据',
        collocations: 'demonstrate that, demonstrate how', example: 'The experiment demonstrates how the enzyme works.', exampleZh: '该实验演示了这种酶如何起作用。',
        swap: '与 show 可换，但 demonstrate 更正式且暗示证据充分。'
      },
      {
        word: 'show', core: '最通用的“显示”', focus: '让某事物被看见或理解', degree: '中', formality: '中性/口语',
        context: '日常、图表、实验', emotion: '中性',
        collocations: 'show that, show how', example: 'The graph shows a steady decline.', exampleZh: '图表显示持续下降。',
        swap: '几乎所有语境都可替换 indicate/demonstrate，但正式度较低。'
      }
    ],
    exercises: [
      {
        type: 'choice', sentence: 'The survey ___ that most students prefer online courses, although the sample was small.',
        zh: '调查表明多数学生更喜欢在线课程，尽管样本较小。',
        options: ['demonstrates', 'indicates', 'proves', 'convinces'], answer: 1,
        explanation: '样本小、结论有限，用 indicate（表明/指向）最恰当；demonstrate 和 prove 语气过强，暗示已充分证明。'
      },
      {
        type: 'choice', sentence: 'The experiment ___ that the drug reduces inflammation in mice.',
        zh: '该实验证明这种药能减轻小鼠的炎症。',
        options: ['indicates', 'demonstrates', 'suggests', 'implies'], answer: 1,
        explanation: '实验提供了直接证据，demonstrates（证明/演示）最合适。indicate 和 suggest 语气较弱，implies 表示“暗示”，主体通常是人或陈述。'
      },
      {
        type: 'choice', sentence: 'A flashing red light ___ that the battery is low.',
        zh: '闪烁的红灯表示电量不足。',
        options: ['demonstrates', 'indicates', 'proves', 'argues'], answer: 1,
        explanation: '指示灯发出信号，用 indicate（指示）。demonstrate 需要展示过程或证据，prove 语气过强。'
      },
      {
        type: 'swap', a: 'indicate', b: 'demonstrate', sentence: 'The data indicate / demonstrate that the policy works.',
        answer: false,
        explanation: '语法上都成立，但证据强度不同：indicate 只是“指向”，demonstrate 表示“已证明”。若数据只是相关性，不能换成 demonstrate。'
      },
      {
        type: 'zhchoice', sentence: '早期数据___这种疗法可能有效，但试验规模仍然很小。',
        options: ['indicate', 'demonstrate', 'prove', 'convince'], answer: 0,
        explanation: '样本小、结论有限，数据只是“指向”某种可能，用 indicate。demonstrate/prove 语气过强，convince 的宾语通常是人。'
      },
    ]
  },
  {
    id: 'g-acquire',
    title: 'acquire / obtain / gain',
    core: '三者都表示“获得”，但对象和方式不同：acquire 多为逐渐习得能力或知识，obtain 多为通过申请或努力取得具体事物，gain 多为逐渐增加经验、优势或体重。',
    note: '记搭配比记中文更有效：acquire knowledge / a skill / a taste；obtain permission / a degree / a visa；gain experience / confidence / weight。',
    members: [
      {
        word: 'acquire', core: '逐渐习得/购得', focus: '长期过程中获得并内化', degree: '中', formality: '正式',
        context: '语言习得、技能、资产收购', emotion: '中性',
        collocations: 'acquire knowledge, acquire a skill', example: 'Children acquire their first language without formal instruction.', exampleZh: '儿童无需正式教学就能习得母语。',
        swap: '与 obtain 在“获得资产”义上可换，但“习得知识”只能用 acquire。'
      },
      {
        word: 'obtain', core: '通过努力/申请取得', focus: '具体物品、许可、学位等', degree: '中', formality: '正式',
        context: '行政、法律、学术申请', emotion: '中性',
        collocations: 'obtain permission, obtain a degree', example: 'You must obtain a visa before travelling.', exampleZh: '旅行前必须获得签证。',
        swap: '日常口语中常换为 get；不与 knowledge 搭配表“学习”。'
      },
      {
        word: 'gain', core: '逐渐增加/赢得', focus: '经验、优势、信任、体重等的增加', degree: '中', formality: '中性',
        context: '职业发展、比赛、健康', emotion: '偏积极（除 gain weight）',
        collocations: 'gain experience, gain confidence, gain weight', example: 'She gained valuable experience during the internship.', exampleZh: '她在实习期间获得了宝贵经验。',
        swap: '与 acquire 在“获得经验”上接近，但 gain 更强调“增加”的过程。'
      }
    ],
    exercises: [
      {
        type: 'choice', sentence: 'Children ___ language through interaction, not by memorizing rules.',
        zh: '儿童通过互动习得语言，而不是靠背诵规则。',
        options: ['obtain', 'acquire', 'gain', 'achieve'], answer: 1,
        explanation: '语言能力是逐渐内化的，固定搭配为 acquire language / language acquisition。obtain 用于具体事物或许可，gain 强调增加。'
      },
      {
        type: 'choice', sentence: 'You must ___ written permission before reproducing the images.',
        zh: '复制这些图片前必须获得书面许可。',
        options: ['acquire', 'obtain', 'gain', 'earn'], answer: 1,
        explanation: 'permission 的正式搭配是 obtain permission；acquire 侧重习得，gain 侧重增加，earn 表示“赢得”。'
      },
      {
        type: 'choice', sentence: 'She ___ valuable experience during her internship.',
        zh: '她在实习期间获得了宝贵经验。',
        options: ['obtained', 'gained', 'acquired', 'achieved'], answer: 1,
        explanation: 'gain experience 是最自然的搭配，强调经验逐步积累。obtain experience 不地道，acquire experience 可接受但较少。'
      },
      {
        type: 'swap', a: 'acquire', b: 'obtain', sentence: 'The company acquired / obtained a smaller rival.',
        answer: false,
        explanation: '“收购公司”用 acquire a company；obtain a company 不表示收购，只表示“得到”。此处不能互换。'
      },
      {
        type: 'zhchoice', sentence: '她通过多年练习___了流利的法语，而不是靠背单词。',
        options: ['acquired', 'obtained', 'gained', 'achieved'], answer: 0,
        explanation: '语言能力是逐渐内化的，用 acquire（习得）。obtain 用于具体事物或许可；gain 强调增加；achieve 的宾语通常是目标或成功。'
      },
    ]
  },
  {
    id: 'g-affect',
    title: 'affect / effect / influence',
    core: 'affect 是动词“影响”，effect 通常作名词“影响/效果”，influence 可作动词或名词，常指潜移默化、较长期的影响。',
    note: '最常见的失分点不是词义，而是词性：affect 动词、effect 名词。先判断句子需要动词还是名词。',
    members: [
      {
        word: 'affect', core: '动词：直接产生影响', focus: '常用于负面或客观变化', degree: '中', formality: '中性',
        context: '健康、政策、情绪、结果', emotion: '常偏负面',
        collocations: 'be affected by, seriously affect', example: 'The drought affected crops across the region.', exampleZh: '干旱影响了整个地区的农作物。',
        swap: '不能与 effect 互换词性；effect 作动词是“实现”，含义不同。'
      },
      {
        word: 'effect', core: '名词：影响、效果', focus: '结果或作用', degree: '中', formality: '中性偏正式',
        context: '因果分析、药物效果、政策评估', emotion: '中性',
        collocations: 'have an effect on, take effect, side effect', example: 'The policy had little effect on unemployment.', exampleZh: '该政策对失业影响甚微。',
        swap: '作动词时 effect = 实现/促成，非常正式，不可与 affect 混用。'
      },
      {
        word: 'influence', core: '潜移默化或长期的影响', focus: '对人或决策的塑造', degree: '中', formality: '中性',
        context: '教育、家庭、舆论、决策', emotion: '中性',
        collocations: 'influence on, under the influence of', example: 'Her mentor influenced her decision to study medicine.', exampleZh: '她的导师影响了她学医的决定。',
        swap: '与 affect 常可换，但 influence 更强调“对人或选择施加作用”，可作名词。'
      }
    ],
    exercises: [
      {
        type: 'choice', sentence: 'The new policy will ___ thousands of small businesses.',
        zh: '新政策将影响数千家小企业。',
        options: ['effect', 'affect', 'influence on', 'make effect'], answer: 1,
        explanation: '这里需要动词，且直接接宾语，用 affect。effect 作动词意为“实现”，不表示“影响”；influence on 多作名词搭配。'
      },
      {
        type: 'choice', sentence: 'The medicine had an immediate ___ on the pain.',
        zh: '这种药对疼痛立刻起了作用。',
        options: ['affect', 'effect', 'influence', 'affection'], answer: 1,
        explanation: 'have an effect on 是固定搭配，effect 为名词。affect 是动词，affection 意为“喜爱”。'
      },
      {
        type: 'choice', sentence: 'His mentor ___ his decision to become a doctor.',
        zh: '他的导师影响了他成为医生的决定。',
        options: ['affected', 'effected', 'influenced', 'impacted on'], answer: 2,
        explanation: '对人生选择的长期塑造常用 influence；affected 也可表示影响，但更偏“造成变化”，effected 意为“实现”。'
      },
      {
        type: 'swap', a: 'affect', b: 'influence', sentence: 'The weather affects / influences crop yields.',
        answer: true,
        explanation: '此处两者都成立：affect 更客观直接，influence 更强调对结果的作用。语体略有差异，但不算错。'
      },
      {
        type: 'zhchoice', sentence: '长期睡眠不足会___你的注意力和记忆力。',
        options: ['affect', 'effect', 'influence', 'impact'], answer: 0,
        explanation: '这里需要及物动词直接带宾语，用 affect。effect 通常作名词；influence 也可作动词但更强调潜移默化；impact 作动词时常接 on。'
      },
    ]
  }
];

/* 训练题库之外的补充：例句挖空与介词题由词库动态生成 */
const PRONUNCIATION_NOTE = '发音由浏览器 SpeechSynthesis 提供，音质取决于系统已安装的英语语音包。';
