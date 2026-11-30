export type TransitionType =
  | 'shutter'
  | 'slide-left'
  | 'glitch'
  | 'iris'
  | 'flip-3d'
  | 'zoom-blur'
  | 'split-h'
  | 'radial'
  | 'news-wipe'
  | 'curtain'
  | 'gold-sweep';

export type BackgroundThemeId =
  | 'obsidian-grid'
  | 'dev-midnight'
  | 'crimson-alert'
  | 'cyber-blueprint'
  | 'arcade-teal'
  | 'viral-indigo'
  | 'tech-slate'
  | 'reverse-amber'
  | 'diagnostic-emerald'
  | 'neural-violet'
  | 'pipeline-indigo'
  | 'caution-graphite'
  | 'newsroom-crimson'
  | 'discord-blurple'
  | 'scale-midnight'
  | 'policy-split'
  | 'golden-finale'
  | 'binary-scan'
  | 'shield-emerald'
  | 'workbench-slate'
  | 'claude-warm'
  | 'poll-indigo';

export type SfxKind =
  | 'whoosh'
  | 'exit-whoosh'
  | 'glitch'
  | 'impact'
  | 'pop'
  | 'spark'
  | 'clack'
  | 'tick'
  | 'stamp'
  | 'riser'
  | 'chime'
  | 'buzz'
  | 'swell'
  | 'coin'
  | 'zap'
  | 'ping'
  | 'collapse'
  | 'slide';

export interface SceneChapter {
  id: number;
  title: string;
  subtitle: string;
  start: number;
  end: number;
  accentColor: string;
}

export interface MontageSegment {
  id: string;
  sceneId: number;
  start: number;
  end: number;
  title: string;
  visualIdea: string;
  bgTheme: BackgroundThemeId;
  bgLabel: string;
  transition: TransitionType;
  accentColor: string;
  bgPrimary: string;
  bgSecondary: string;
}

export interface CaptionCue {
  id: number;
  start: number;
  end: number;
  text: string;
  sceneId: number;
}

export interface SfxCue {
  id: string;
  time: number;
  kind: SfxKind;
  label: string;
  volume?: number;
}

export const VIDEO_SRC =
  '/assets/aistudio/km_20261129_360p_12f_20261129_200329_0bcb57f1.mp4';

// Skip the 5.5s non-speech intro so the video opens directly on "تخيل معي..."
export const START_OFFSET = 5.5;
export const TOTAL_DURATION = 394.18;

export const SCENES: SceneChapter[] = [
  {
    id: 1,
    title: 'المشهد الأول: سنة من عمرك في ساعات',
    subtitle: 'تخيل معي، محاكاة التطوير، وصدمة الـ 4 ساعات و39 دقيقة',
    start: START_OFFSET,
    end: 51.0,
    accentColor: '#F59E0B',
  },
  {
    id: 2,
    title: 'المشهد الثاني: قصة فريا هولمير',
    subtitle: 'لعبة تتريس الدوارة 90° واستنساخها بالذكاء الاصطناعي',
    start: 51.0,
    end: 105.0,
    accentColor: '#14B8A6',
  },
  {
    id: 3,
    title: 'المشهد الثالث: ما هي الهندسة العكسية؟',
    subtitle: 'كيف تصل اللعبة للاعب؟ والتحليل العكسي لملفاتها',
    start: 105.0,
    end: 180.0,
    accentColor: '#38BDF8',
  },
  {
    id: 4,
    title: 'المشهد الرابع: أين يدخل الذكاء الاصطناعي؟',
    subtitle: 'تقليص الوقت والجهد وخطوات إعادة البناء',
    start: 180.0,
    end: 246.5,
    accentColor: '#A78BFA',
  },
  {
    id: 5,
    title: 'المشهد الخامس: إلغاء تجربة ReVamp',
    subtitle: 'قرار استوديو Digital Sun ومعضلة المطورين المستقلين',
    start: 246.5,
    end: 312.2,
    accentColor: '#F43F5E',
  },
  {
    id: 6,
    title: 'المشهد السادس: عدو أم أداة إبداع؟',
    subtitle: 'توجيهات Anthropic Claude Code والفرق بين الإلهام والنسخ',
    start: 312.2,
    end: 363.2,
    accentColor: '#10B981',
  },
  {
    id: 7,
    title: 'المشهد السابع: الخاتمة وسؤال النقاش',
    subtitle: 'مستقبل الألعاب المستقلة ودعوة التعليقات',
    start: 363.2,
    end: TOTAL_DURATION,
    accentColor: '#FBBF24',
  },
];

export const SEGMENTS: MontageSegment[] = [
  {
    id: 'seg-01',
    sceneId: 1,
    start: START_OFFSET,
    end: 10.0,
    title: 'تخيل معي: سنة كاملة من حياتك',
    visualIdea: 'دخول فوري على تخيل معي + عداد 365 يوم متسارع وخروج سلس',
    bgTheme: 'obsidian-grid',
    bgLabel: 'شبكة الاستوديو الداكنة',
    transition: 'shutter',
    accentColor: '#F59E0B',
    bgPrimary: '#07090F',
    bgSecondary: '#111827',
  },
  {
    id: 'seg-02',
    sceneId: 1,
    start: 10.0,
    end: 22.2,
    title: 'محاكاة تطوير اللعبة وإصلاح الأخطاء',
    visualIdea: 'محاكاة حية للعبة 2D: فتح المحرك، برمجة، تصميم، تجربة، إصلاح خطأ، ثم النشر',
    bgTheme: 'dev-midnight',
    bgLabel: 'بيئة محرك الألعاب الحية',
    transition: 'slide-left',
    accentColor: '#38BDF8',
    bgPrimary: '#0B1220',
    bgSecondary: '#162033',
  },
  {
    id: 'seg-03',
    sceneId: 1,
    start: 22.2,
    end: 37.5,
    title: 'صدمة 4:39 ومنافسة الاستنساخ الفوري',
    visualIdea: 'عداد 04:39 المتسارع + توليد نسخة منافسة بالذكاء الاصطناعي + مقارنة سنة كاملة مقابل ساعات بتزامن كلمة بكلمة',
    bgTheme: 'crimson-alert',
    bgLabel: 'خلفية الإنذار القرمزية',
    transition: 'glitch',
    accentColor: '#EF4444',
    bgPrimary: '#1A080D',
    bgSecondary: '#2D0A14',
  },
  {
    id: 'seg-04',
    sceneId: 1,
    start: 37.5,
    end: 51.0,
    title: 'إيقاف مفاجئ: الهندسة العكسية وقلق العرض',
    visualIdea: 'شريط توقف تحذيري + تفكيك مكعب اللعبة بالليزر + نبض قلق الاستوديوهات وقفل زر العرض للجمهور',
    bgTheme: 'cyber-blueprint',
    bgLabel: 'مخطط هندسي أزرق',
    transition: 'iris',
    accentColor: '#06B6D4',
    bgPrimary: '#08141E',
    bgSecondary: '#0F2436',
  },
  {
    id: 'seg-05',
    sceneId: 2,
    start: 51.0,
    end: 76.5,
    title: 'قصة فريا وتدوير تتريس 90° والانتشار',
    visualIdea: 'مارس 2026 ورفع مقطع فريا + محاكاة تتريس سريعة تدور 90° عند الاستقرار + انفجار المشاهدات وتعليقات الجمهور',
    bgTheme: 'arcade-teal',
    bgLabel: 'شبكة أركيد تفاعلية',
    transition: 'flip-3d',
    accentColor: '#14B8A6',
    bgPrimary: '#091B1E',
    bgSecondary: '#102B30',
  },
  {
    id: 'seg-06',
    sceneId: 2,
    start: 76.5,
    end: 105.0,
    title: 'النسخ بالذكاء الاصطناعي واستياء فريا',
    visualIdea: 'مشاهدة المقطع ومسح الفكرة + توليد النسخة بالذكاء الاصطناعي وظهور النسخة بعد 04:39 + اقتباس فريا والمقارنة',
    bgTheme: 'viral-indigo',
    bgLabel: 'خلفية المنصات النيلية',
    transition: 'zoom-blur',
    accentColor: '#818CF8',
    bgPrimary: '#0E1024',
    bgSecondary: '#191D3D',
  },
  {
    id: 'seg-07',
    sceneId: 3,
    start: 105.0,
    end: 115.5,
    title: 'مشروع Godot و Unity: الملفات والكود والموارد',
    visualIdea: 'شعارات المحركات + بناء شجرة الملفات والأنواع البرمجية متزامنة مع النطق',
    bgTheme: 'tech-slate',
    bgLabel: 'هندسة البرمجيات الرمادية',
    transition: 'split-h',
    accentColor: '#38BDF8',
    bgPrimary: '#0A1622',
    bgSecondary: '#13263A',
  },
  {
    id: 'seg-08',
    sceneId: 3,
    start: 115.5,
    end: 126.8,
    title: 'التصدير: ماذا يصل فعلاً لجهاز اللاعب؟',
    visualIdea: 'قفل المشروع الأصلي + إرسال الحزمة التنفيذية + شاشة تشغيل اللاعب',
    bgTheme: 'cyber-blueprint',
    bgLabel: 'مسار التصدير التنفيذي',
    transition: 'slide-left',
    accentColor: '#06B6D4',
    bgPrimary: '#08141E',
    bgSecondary: '#0F2436',
  },
  {
    id: 'seg-09',
    sceneId: 3,
    start: 126.8,
    end: 154.5,
    title: 'الهندسة العكسية وفحص البنية بلا كود أصلي',
    visualIdea: 'السهم العكسي + ماسح الباينري Hex + استنتاج البنية والوظائف متزامن بالثانية',
    bgTheme: 'reverse-amber',
    bgLabel: 'مصفوفة التحليل العكسي',
    transition: 'flip-3d',
    accentColor: '#F59E0B',
    bgPrimary: '#13110B',
    bgSecondary: '#221D11',
  },
  {
    id: 'seg-10',
    sceneId: 3,
    start: 154.5,
    end: 166.5,
    title: 'الأنظمة الأربع والتحذير المهم',
    visualIdea: 'محاكاة أنظمة اللعب والواجهات والمراحل والمكونات ثم تنبيه عدم عودة مشروع Godot',
    bgTheme: 'diagnostic-emerald',
    bgLabel: 'فحص الأنظمة الزمردي',
    transition: 'shutter',
    accentColor: '#10B981',
    bgPrimary: '#081917',
    bgSecondary: '#0F2A27',
  },
  {
    id: 'seg-11',
    sceneId: 3,
    start: 166.5,
    end: 180.0,
    title: 'حدود الهندسة العكسية ومستويات الحماية',
    visualIdea: 'غياب الترتيب والتعليقات + مقياس الحماية والتشفير وخلاصة التحليل',
    bgTheme: 'binary-scan',
    bgLabel: 'ماسح الحماية والتشفير',
    transition: 'iris',
    accentColor: '#22D3EE',
    bgPrimary: '#07131A',
    bgSecondary: '#0E2430',
  },
  {
    id: 'seg-12',
    sceneId: 4,
    start: 180.0,
    end: 203.0,
    title: 'دور الذكاء الاصطناعي: الماضي مقابل الحاضر',
    visualIdea: 'السؤال الأهم + فريق الخبراء والوقت الطويل + 3 نوافذ تحليل الذكاء الاصطناعي',
    bgTheme: 'neural-violet',
    bgLabel: 'شبكة عصبية بنفسجية',
    transition: 'radial',
    accentColor: '#A78BFA',
    bgPrimary: '#110E22',
    bgSecondary: '#1E183C',
  },
  {
    id: 'seg-13',
    sceneId: 4,
    start: 203.0,
    end: 214.0,
    title: 'مسار الـ 5 خطوات المتتابعة',
    visualIdea: 'انبثاق 5 بطاقات متزامنة من ملفات اللعبة حتى النموذج الجديد المشابه',
    bgTheme: 'pipeline-indigo',
    bgLabel: 'مسار المعالجة المتسلسل',
    transition: 'slide-left',
    accentColor: '#60A5FA',
    bgPrimary: '#0C1329',
    bgSecondary: '#16234B',
  },
  {
    id: 'seg-14',
    sceneId: 4,
    start: 214.0,
    end: 228.5,
    title: 'وهم الزر السحري والعمل البشري',
    visualIdea: 'نقر زر الاستخراج الفوري ورفضه + 3 مراحل من التحليل البشري والاختبارات',
    bgTheme: 'caution-graphite',
    bgLabel: 'جرافيت التحذير الصناعي',
    transition: 'glitch',
    accentColor: '#FBBF24',
    bgPrimary: '#141418',
    bgSecondary: '#24232A',
  },
  {
    id: 'seg-15',
    sceneId: 4,
    start: 228.5,
    end: 246.5,
    title: 'تقلص الوقت والجهد والتمهيد للقصة الواقعية',
    visualIdea: 'تقلص الجهد -85% + انخفاض حاجز الخبرة + بطاقة الانتقال لقصة واقعية',
    bgTheme: 'workbench-slate',
    bgLabel: 'مقياس الكفاءة والجهد',
    transition: 'zoom-blur',
    accentColor: '#F59E0B',
    bgPrimary: '#12131A',
    bgSecondary: '#212230',
  },
  {
    id: 'seg-16',
    sceneId: 5,
    start: 246.5,
    end: 262.5,
    title: 'أكتوبر 2026: Digital Sun وتجربة ReVamp',
    visualIdea: 'خبر أكتوبر 2026 + Moonlighter و ReVamp + دورة تحميل اللاعبين وإرسال الملاحظات',
    bgTheme: 'newsroom-crimson',
    bgLabel: 'غرفة الأخبار الوثائقية',
    transition: 'news-wipe',
    accentColor: '#F43F5E',
    bgPrimary: '#190C12',
    bgSecondary: '#29131C',
  },
  {
    id: 'seg-17',
    sceneId: 5,
    start: 262.5,
    end: 282.2,
    title: 'تغيير الخطة واللجوء إلى Discord',
    visualIdea: 'تغيير الخطة + واجهة Discord الاحترافية وخروجها الانسيابي + سلسلة خطر النسخ المقلدة',
    bgTheme: 'discord-blurple',
    bgLabel: 'مجتمع ديسكورد المغلق',
    transition: 'glitch',
    accentColor: '#818CF8',
    bgPrimary: '#111326',
    bgSecondary: '#1C1F3E',
  },
  {
    id: 'seg-18',
    sceneId: 5,
    start: 282.2,
    end: 312.2,
    title: 'معضلة المستقلين وميزان القرار',
    visualIdea: 'اكتشاف الأخطاء + مخاطر التحليل + الميزان ذو القاعدة النصف دائرية',
    bgTheme: 'scale-midnight',
    bgLabel: 'ميزان القرار الليلي',
    transition: 'curtain',
    accentColor: '#38BDF8',
    bgPrimary: '#0B101B',
    bgSecondary: '#172033',
  },
  {
    id: 'seg-19',
    sceneId: 6,
    start: 312.2,
    end: 333.8,
    title: 'عدو أم أداة؟ الإبداع مقابل النسخ دون إذن',
    visualIdea: 'نفي العداوة + مقارنة المطور المبدع والنسخ المقلد + درع الملكية الفكرية',
    bgTheme: 'shield-emerald',
    bgLabel: 'توازن الإبداع والملكية',
    transition: 'split-h',
    accentColor: '#10B981',
    bgPrimary: '#091714',
    bgSecondary: '#122923',
  },
  {
    id: 'seg-20',
    sceneId: 6,
    start: 333.8,
    end: 363.2,
    title: 'توجيهات Anthropic Claude Code وحدود الإلهام',
    visualIdea: 'Claude Code + منع النسخ باسم مختلف + معادلة التوازن بين الحماية والإلهام',
    bgTheme: 'claude-warm',
    bgLabel: 'لوحة سياسات Claude Code',
    transition: 'flip-3d',
    accentColor: '#F59E0B',
    bgPrimary: '#16110E',
    bgSecondary: '#261D17',
  },
  {
    id: 'seg-21',
    sceneId: 7,
    start: 363.2,
    end: 377.2,
    title: 'الخلاصة: المشكلة في الاستغلال لا الأداة',
    visualIdea: 'هالة الأداة الذهبية + كشف أصل المشكلة + حماية تعب المطورين',
    bgTheme: 'golden-finale',
    bgLabel: 'ختام الاستوديو الذهبي',
    transition: 'gold-sweep',
    accentColor: '#FBBF24',
    bgPrimary: '#12100A',
    bgSecondary: '#221C0E',
  },
  {
    id: 'seg-22',
    sceneId: 7,
    start: 377.2,
    end: TOTAL_DURATION,
    title: 'سؤال النقاش والتعليقات وختام السلام',
    visualIdea: 'تصويت تفاعلي + واجهة يوتيوب 16:9 مع كتابة تعليق حي + السلام عليكم وإغلاق بالأسود',
    bgTheme: 'poll-indigo',
    bgLabel: 'لوحة تفاعل الجمهور',
    transition: 'radial',
    accentColor: '#38BDF8',
    bgPrimary: '#0B1020',
    bgSecondary: '#161F38',
  },
];

export const CAPTIONS: CaptionCue[] = [
  { id: 1, sceneId: 1, start: 5.5, end: 10.0, text: 'تخيل معي... إنك قضيت سنة كاملة من حياتك في تطوير لعبة' },
  { id: 2, sceneId: 1, start: 10.0, end: 14.2, text: 'كل يوم تفتح المحرك، تبرمج، تصمم، تجرب، وتصلح أخطاء' },
  { id: 3, sceneId: 1, start: 14.2, end: 19.0, text: 'يمكن حتى ضحيت بوقتك وراحتك عشان تطلع لعبتك بالشكل اللي تبيه' },
  { id: 4, sceneId: 1, start: 19.0, end: 22.2, text: 'وبعد كل هذا التعب... قررت أخيرًا تعرض لعبتك للعالم' },
  { id: 5, sceneId: 1, start: 22.2, end: 30.6, text: 'لكن بعد أربع ساعات و39 دقيقة بس... شخص آخر ينشر لعبة تشبه فكرتك ويقول إنه صنعها بالذكاء الاصطناعي!' },
  { id: 6, sceneId: 1, start: 30.6, end: 37.5, text: 'يا إخوان 4 ساعات و39 دقيقة! أنت قضيت سنة في تطوير لعبتك، وشخص ثاني طلع بنسخة مشابهة خلال ساعات!' },
  { id: 7, sceneId: 1, start: 37.5, end: 44.8, text: 'لكن وقف... الموضوع مو بس تقليد أفكار، فيه تقنية اسمها الهندسة العكسية بدأت تثير قلق الاستوديوهات' },
  { id: 8, sceneId: 1, start: 44.8, end: 51.0, text: 'واليوم بنفهم كيف تعمل، وليش خلت بعض المطورين يخافون حتى من عرض ألعابهم للجمهور!' },

  { id: 9, sceneId: 2, start: 51.0, end: 59.5, text: 'خلونا نرجع للقصة الأولى: في مارس 2026، مطورة الألعاب فريا هولمير نشرت مقطعًا قصير لتجربة كانت تشتغل عليها' },
  { id: 10, sceneId: 2, start: 59.5, end: 65.0, text: 'فكرة اللعبة كانت مستوحاة من تتريس، لكن فيها إضافة غريبة وممتعة...' },
  { id: 11, sceneId: 2, start: 65.0, end: 71.0, text: 'كل ما تستقر قطعة في مكانها، لوحة اللعب كلها تدور 90 درجة! فكرة جبارة صح؟' },
  { id: 12, sceneId: 2, start: 71.0, end: 76.5, text: 'إي نعم يا إخوان، الفكرة انتشرت والناس أعجبت فيها وبدأوا يطالبون بنسخة قابلة للعب' },
  { id: 13, sceneId: 2, start: 76.5, end: 86.8, text: 'لكن المفاجأة إن شخصًا شاهد المقطع، واستخدم أدوات الذكاء الاصطناعي وظهر بنسخته بعد 4 ساعات و39 دقيقة!' },
  { id: 14, sceneId: 2, start: 86.8, end: 94.2, text: 'وفريا عبّرت عن استيائها، وقالت إن مثل هذه التصرفات تقلل رغبتها في مشاركة تقدم مشاريعها مع الجمهور' },
  { id: 15, sceneId: 2, start: 94.2, end: 105.0, text: 'الشخص ما احتاج يحصل على ملفات لعبتها الأصلية؛ كان عنده عرض مرئي يوضح طريقة اللعب... وهذا يقودنا لشيء أكبر' },

  { id: 16, sceneId: 3, start: 105.0, end: 115.5, text: 'خلونا أولًا نفهم كيف توصل اللعبة لجهاز اللاعب: في Godot أو Unity عندك مشروع فيه ملفات وكود وموارد' },
  { id: 17, sceneId: 3, start: 115.5, end: 126.8, text: 'لكن لما تصدر اللعبة وتنشرها، أنت ما تعطي اللاعب مشروعك الأصلي كامل؛ بل تعطيه نسخة قابلة للتشغيل فقط' },
  { id: 18, sceneId: 3, start: 126.8, end: 138.0, text: 'وهنا ندخل على الهندسة العكسية: محاولة فهم كيف صُنع البرنامج وكيف يشتغل انطلاقًا من النسخة اللي وصلت إليك' },
  { id: 19, sceneId: 3, start: 138.0, end: 147.5, text: 'ببساطة، مو لازم يكون معك ملفات المشروع بل تحاول تفهم العمل من نسخة اللعبة نفسها!' },
  { id: 20, sceneId: 3, start: 147.5, end: 154.5, text: 'يعني بدل ما يكون عندك الكود الأصلي، تحاول تفهم البنية والوظائف من البرنامج المنشور نفسه' },
  { id: 21, sceneId: 3, start: 154.5, end: 161.5, text: 'وهنا ممكن تحاول فهم طريقة عمل أنظمة اللعب، والواجهات، والمراحل، وطريقة تفاعل المكونات مع بعضها' },
  { id: 22, sceneId: 3, start: 161.5, end: 173.0, text: 'لكن انتبهوا: الهندسة العكسية ما تعني إن البرنامج يرجع لك مشروع Godot الأصلي بكل ملفاته وترتيبه وتعليقاته' },
  { id: 23, sceneId: 3, start: 173.0, end: 180.0, text: 'هي عملية تحليل وإعادة فهم، ونتائجها تختلف حسب طريقة بناء اللعبة وحمايتها' },

  { id: 24, sceneId: 4, start: 180.0, end: 187.0, text: 'طيب، السؤال الأهم: وش علاقة الذكاء الاصطناعي بكل هذا؟ تخيل حصلت على نسخة وتبغى تفهم كيف تعمل' },
  { id: 25, sceneId: 4, start: 187.0, end: 192.8, text: 'في السابق، لو كنت بتحلل برنامج كبير كنت تحتاج فريقًا خبيرًا ووقتًا طويلًا جدًا' },
  { id: 26, sceneId: 4, start: 192.8, end: 203.0, text: 'أما الحين، فالذكاء الاصطناعي يساعد في تحليل البرنامج وشرح بنية الكود وفهم الأنظمة وإعادة كتابة وظائف مشابهة' },
  { id: 27, sceneId: 4, start: 203.0, end: 214.0, text: 'ملفات اللعبة ← تحليل بنيتها ← فهم بعض الأنظمة ← إعادة بناء أجزاء منها ← نموذج يشبه التجربة الأصلية' },
  { id: 28, sceneId: 4, start: 214.0, end: 228.5, text: 'لكن خلونا نكون دقيقين: الذكاء الاصطناعي ما يضغط زر فيستخرج لعبة كاملة؛ العملية تحتاج تحليلًا بشريًا وتجارب وإعادة برمجة' },
  { id: 29, sceneId: 4, start: 228.5, end: 235.5, text: 'لكنه يقلل الوقت والجهد بشكل هائل، وهذا هو مصدر القلق الحقيقي' },
  { id: 30, sceneId: 4, start: 235.5, end: 242.5, text: 'الشيء اللي كان يحتاج فريقًا متخصصًا صار أسهل على أشخاص يمتلكون أدوات حديثة وخبرة أقل' },
  { id: 31, sceneId: 4, start: 242.5, end: 246.5, text: 'والحين نصل إلى قصة تثبت إن الموضوع مو مجرد خوف على الإنترنت...' },

  { id: 32, sceneId: 5, start: 246.5, end: 254.5, text: 'في أكتوبر 2026، استوديو Digital Sun المعروف بلعبة Moonlighter كان يستعد لتجربة عامة للعبته ReVamp' },
  { id: 33, sceneId: 5, start: 254.5, end: 262.5, text: 'الفكرة كانت يحمل اللاعبون نسخة تجريبية ويجربوها ويرسلوا ملاحظاتهم للاستوديو، وهذا شيء طبيعي جدًا' },
  { id: 34, sceneId: 5, start: 262.5, end: 271.2, text: 'لكن الاستوديو غيّر خطته! قرر يبدأ بتجربة محدودة عبر مجتمع Discord بدلًا من فتح نسخة عامة للجميع' },
  { id: 35, sceneId: 5, start: 271.2, end: 282.2, text: 'طيب ليش؟ الاستوديو قلق من تحليل الألعاب بالهندسة العكسية وإعادة بنائها ونشر نسخة مقلدة قبل صدور اللعبة الأصلية' },
  { id: 36, sceneId: 5, start: 282.2, end: 297.2, text: 'تخيلوا: كاستوديو مستقل تحتاج لاعبين يكتشفون الأخطاء، لكن مجرد ما تعطيهم نسخة للتنزيل تفتح احتمال تحليل ملفاتها' },
  { id: 37, sceneId: 5, start: 297.2, end: 312.2, text: 'وهنا خيار صعب: إما توسع التجربة وتكسب انتشارًا أكبر، أو تقلل الوصول للنسخة عشان تحمي المشروع' },

  { id: 38, sceneId: 6, start: 312.2, end: 325.8, text: 'هل صار الذكاء الاصطناعي عدو للمبرمجين؟ لا مو بالضرورة؛ نفرق بين بناء لعبة أصلية وبين إعادة إنتاج عمل غيرك دون إذن' },
  { id: 39, sceneId: 6, start: 325.8, end: 333.8, text: 'الأول مطور مبدع يستفيد من التقنية، أما الثاني فقد يدخل في مشكلات تتعلق بحقوق الملكية الفكرية' },
  { id: 40, sceneId: 6, start: 333.8, end: 342.5, text: 'شركة Anthropic تدخلت وأعلنت توجيهات في Claude Code تمنع إعادة إنشاء لعبة محددة لشخص آخر حتى لو تغير اسمها' },
  { id: 41, sceneId: 6, start: 342.5, end: 352.5, text: 'ثم عدلت التوجيهات لتحقق توازنًا بين حماية الألعاب الأصلية والسماح بألعاب جديدة مستوحاة من أسلوب معين' },
  { id: 42, sceneId: 6, start: 352.5, end: 363.2, text: 'كيف تساعد الناس على الإبداع دون أن تتحول أدواتك إلى وسيلة لنسخ أعمال الآخرين؟' },

  { id: 43, sceneId: 7, start: 363.2, end: 377.2, text: 'الذكاء الاصطناعي ممكن يكون من أعظم الأدوات لمطوري الألعاب؛ المشكلة مو في استخدامه، المشكلة لما تستغل تعب غيرك دون حق' },
  { id: 44, sceneId: 7, start: 377.2, end: 384.5, text: 'والحين أبي أسألك سؤال: هل تشوف هذا تطورًا طبيعيًا في التقنية، ولا تهديدًا حقيقيًا لمستقبل المطورين المستقلين؟' },
  { id: 45, sceneId: 7, start: 384.5, end: TOTAL_DURATION, text: 'اكتب رأيك بالتعليقات، أبي أشوف آراءكم! والسلام عليكم ورحمة الله وبركاته' },
];

export interface TimedPhrase {
  start: number;
  end: number;
  text: string;
}

export const TIMED_CAPTION_PHRASES: TimedPhrase[] = [
  // Scene 1
  { start: 5.5, end: 7.25, text: 'تخيل معي...' },
  { start: 7.25, end: 10.0, text: 'إنك قضيت سنة كاملة من حياتك في تطوير لعبة' },
  { start: 10.0, end: 14.2, text: 'كل يوم تفتح المحرك، تبرمج، تصمم، تجرب، وتصلح أخطاء' },
  { start: 14.2, end: 19.0, text: 'يمكن حتى ضحيت بوقتك وراحتك عشان تطلع لعبتك بالشكل اللي تبيه' },
  { start: 19.0, end: 22.2, text: 'وبعد كل هذا التعب... قررت أخيرًا تعرض لعبتك للعالم' },
  { start: 22.2, end: 25.75, text: 'لكن بعد أربع ساعات و39 دقيقة بس...' },
  { start: 25.75, end: 30.6, text: 'شخص آخر ينشر لعبة تشبه فكرتك ويقول إنه صنعها بالذكاء الاصطناعي!' },
  { start: 30.6, end: 33.75, text: 'يا إخوان 4 ساعات و39 دقيقة! أنت قضيت سنة في تطوير لعبتك،' },
  { start: 33.75, end: 37.5, text: 'وشخص ثاني طلع بنسخة مشابهة خلال ساعات!' },
  { start: 37.5, end: 39.95, text: 'لكن وقف... الموضوع مو بس تقليد أفكار،' },
  { start: 39.95, end: 44.8, text: 'فيه تقنية اسمها الهندسة العكسية بدأت تثير قلق الاستوديوهات' },
  { start: 44.8, end: 51.0, text: 'واليوم بنفهم كيف تعمل، وليش خلت بعض المطورين يخافون حتى من عرض ألعابهم للجمهور!' },

  // Scene 2
  { start: 51.0, end: 54.75, text: 'خلونا نرجع للقصة الأولى: في مارس 2026،' },
  { start: 54.75, end: 59.5, text: 'مطورة الألعاب فريا هولمير نشرت مقطعًا قصير لتجربة كانت تشتغل عليها' },
  { start: 59.5, end: 65.0, text: 'فكرة اللعبة كانت مستوحاة من تتريس، لكن فيها إضافة غريبة وممتعة...' },
  { start: 65.0, end: 71.0, text: 'كل ما تستقر قطعة في مكانها، لوحة اللعب كلها تدور 90 درجة! فكرة جبارة صح؟' },
  { start: 71.0, end: 76.5, text: 'إي نعم يا إخوان، الفكرة انتشرت والناس أعجبت فيها وبدأوا يطالبون بنسخة قابلة للعب' },
  { start: 76.5, end: 79.75, text: 'لكن المفاجأة إن شخصًا شاهد المقطع،' },
  { start: 79.75, end: 83.15, text: 'واستخدم أدوات الذكاء الاصطناعي' },
  { start: 83.15, end: 86.8, text: 'وظهر بنسخته بعد 4 ساعات و39 دقيقة!' },
  { start: 86.8, end: 88.9, text: 'وفريا عبّرت عن استيائها،' },
  { start: 88.9, end: 94.2, text: 'وقالت إن مثل هذه التصرفات تقلل رغبتها في مشاركة تقدم مشاريعها مع الجمهور' },
  { start: 94.2, end: 99.75, text: 'الشخص ما احتاج يحصل على ملفات لعبتها الأصلية؛' },
  { start: 99.75, end: 105.0, text: 'كان عنده عرض مرئي يوضح طريقة اللعب... وهذا يقودنا لشيء أكبر' },

  // Scene 3
  { start: 105.0, end: 108.5, text: 'خلونا أولًا نفهم كيف توصل اللعبة لجهاز اللاعب:' },
  { start: 108.5, end: 115.5, text: 'في Godot أو Unity عندك مشروع فيه ملفات وكود وموارد' },
  { start: 115.5, end: 120.6, text: 'لكن لما تصدر اللعبة وتنشرها، أنت ما تعطي اللاعب مشروعك الأصلي كامل؛' },
  { start: 120.6, end: 126.8, text: 'بل تعطيه نسخة قابلة للتشغيل فقط' },
  { start: 126.8, end: 132.2, text: 'وهنا ندخل على الهندسة العكسية:' },
  { start: 132.2, end: 138.0, text: 'محاولة فهم كيف صُنع البرنامج وكيف يشتغل انطلاقًا من النسخة اللي وصلت إليك' },
  { start: 138.0, end: 147.5, text: 'ببساطة، مو لازم يكون معك ملفات المشروع بل تحاول تفهم العمل من نسخة اللعبة نفسها!' },
  { start: 147.5, end: 154.5, text: 'يعني بدل ما يكون عندك الكود الأصلي، تحاول تفهم البنية والوظائف من البرنامج المنشور نفسه' },
  { start: 154.5, end: 161.5, text: 'وهنا ممكن تحاول فهم طريقة عمل أنظمة اللعب، والواجهات، والمراحل، وطريقة تفاعل المكونات مع بعضها' },
  { start: 161.5, end: 166.5, text: 'لكن انتبهوا: الهندسة العكسية ما تعني إن البرنامج يرجع لك مشروع Godot الأصلي' },
  { start: 166.5, end: 173.0, text: 'بكل ملفاته وترتيبه وتعليقاته' },
  { start: 173.0, end: 180.0, text: 'هي عملية تحليل وإعادة فهم، ونتائجها تختلف حسب طريقة بناء اللعبة وحمايتها' },

  // Scene 4
  { start: 180.0, end: 183.25, text: 'طيب، السؤال الأهم: وش علاقة الذكاء الاصطناعي بكل هذا؟' },
  { start: 183.25, end: 187.0, text: 'تخيل حصلت على نسخة وتبغى تفهم كيف تعمل' },
  { start: 187.0, end: 192.8, text: 'في السابق، لو كنت بتحلل برنامج كبير كنت تحتاج فريقًا خبيرًا ووقتًا طويلًا جدًا' },
  { start: 192.8, end: 203.0, text: 'أما الحين، فالذكاء الاصطناعي يساعد في تحليل البرنامج وشرح بنية الكود وفهم الأنظمة وإعادة كتابة وظائف مشابهة' },
  { start: 203.0, end: 214.0, text: 'ملفات اللعبة ← تحليل بنيتها ← فهم بعض الأنظمة ← إعادة بناء أجزاء منها ← نموذج يشبه التجربة الأصلية' },
  { start: 214.0, end: 220.6, text: 'لكن خلونا نكون دقيقين: الذكاء الاصطناعي ما يضغط زر فيستخرج لعبة كاملة؛' },
  { start: 220.6, end: 228.5, text: 'العملية تحتاج تحليلًا بشريًا وتجارب وإعادة برمجة' },
  { start: 228.5, end: 235.5, text: 'لكنه يقلل الوقت والجهد بشكل هائل، وهذا هو مصدر القلق الحقيقي' },
  { start: 235.5, end: 242.5, text: 'الشيء اللي كان يحتاج فريقًا متخصصًا صار أسهل على أشخاص يمتلكون أدوات حديثة وخبرة أقل' },
  { start: 242.5, end: 246.5, text: 'والحين نصل إلى قصة تثبت إن الموضوع مو مجرد خوف على الإنترنت...' },

  // Scene 5
  { start: 246.5, end: 251.2, text: 'في أكتوبر 2026، استوديو Digital Sun المعروف بلعبة Moonlighter' },
  { start: 251.2, end: 254.5, text: 'كان يستعد لتجربة عامة للعبته ReVamp' },
  { start: 254.5, end: 262.5, text: 'الفكرة كانت يحمل اللاعبون نسخة تجريبية ويجربوها ويرسلوا ملاحظاتهم للاستوديو، وهذا شيء طبيعي جدًا' },
  { start: 262.5, end: 265.2, text: 'لكن الاستوديو غيّر خطته!' },
  { start: 265.2, end: 271.2, text: 'قرر يبدأ بتجربة محدودة عبر مجتمع Discord بدلًا من فتح نسخة عامة للجميع' },
  { start: 271.2, end: 275.8, text: 'طيب ليش؟ الاستوديو قلق من تحليل الألعاب بالهندسة العكسية' },
  { start: 275.8, end: 282.2, text: 'وإعادة بنائها ونشر نسخة مقلدة قبل صدور اللعبة الأصلية' },
  { start: 282.2, end: 289.2, text: 'تخيلوا: كاستوديو مستقل تحتاج لاعبين يكتشفون الأخطاء،' },
  { start: 289.2, end: 297.2, text: 'لكن مجرد ما تعطيهم نسخة للتنزيل تفتح احتمال تحليل ملفاتها' },
  { start: 297.2, end: 303.6, text: 'وهنا خيار صعب: إما توسع التجربة وتكسب انتشارًا أكبر،' },
  { start: 303.6, end: 312.2, text: 'أو تقلل الوصول للنسخة عشان تحمي المشروع' },

  // Scene 6
  { start: 312.2, end: 317.0, text: 'هل صار الذكاء الاصطناعي عدو للمبرمجين؟ لا مو بالضرورة؛' },
  { start: 317.0, end: 325.8, text: 'نفرق بين بناء لعبة أصلية وبين إعادة إنتاج عمل غيرك دون إذن' },
  { start: 325.8, end: 333.8, text: 'الأول مطور مبدع يستفيد من التقنية، أما الثاني فقد يدخل في مشكلات تتعلق بحقوق الملكية الفكرية' },
  { start: 333.8, end: 342.5, text: 'شركة Anthropic تدخلت وأعلنت توجيهات في Claude Code تمنع إعادة إنشاء لعبة محددة لشخص آخر حتى لو تغير اسمها' },
  { start: 342.5, end: 352.5, text: 'ثم عدلت التوجيهات لتحقق توازنًا بين حماية الألعاب الأصلية والسماح بألعاب جديدة مستوحاة من أسلوب معين' },
  { start: 352.5, end: 363.2, text: 'كيف تساعد الناس على الإبداع دون أن تتحول أدواتك إلى وسيلة لنسخ أعمال الآخرين؟' },

  // Scene 7
  { start: 363.2, end: 368.0, text: 'الذكاء الاصطناعي ممكن يكون من أعظم الأدوات لمطوري الألعاب؛' },
  { start: 368.0, end: 372.0, text: 'المشكلة مو في استخدامه،' },
  { start: 372.0, end: 377.2, text: 'المشكلة لما تستغل تعب غيرك دون حق' },
  { start: 377.2, end: 379.0, text: 'والحين أبي أسألك سؤال:' },
  { start: 379.0, end: 381.4, text: 'هل تشوف هذا تطورًا طبيعيًا في التقنية،' },
  { start: 381.4, end: 384.5, text: 'ولا تهديدًا حقيقيًا لمستقبل المطورين المستقلين؟' },
  { start: 384.5, end: 388.85, text: 'اكتب رأيك بالتعليقات، أبي أشوف آراءكم!' },
  { start: 388.85, end: TOTAL_DURATION, text: 'والسلام عليكم ورحمة الله وبركاته' },
];

// Every entrance AND every exit has its own synced SFX cue!
export const SFX_CUES: SfxCue[] = [
  // Scene 1: seg-01 (5.5 - 10.0)
  { id: 'sfx-01', time: 5.55, kind: 'swell', label: 'دخول تخيل معي', volume: 0.65 },
  { id: 'sfx-01b', time: 7.1, kind: 'exit-whoosh', label: 'خروج عنوان البداية', volume: 0.45 },
  { id: 'sfx-02', time: 7.35, kind: 'pop', label: 'ظهور حلقة السنة', volume: 0.6 },
  { id: 'sfx-03', time: 8.1, kind: 'tick', label: 'عداد الأيام 1', volume: 0.45 },
  { id: 'sfx-04', time: 8.8, kind: 'tick', label: 'عداد الأيام 2', volume: 0.45 },
  { id: 'sfx-05', time: 9.45, kind: 'chime', label: 'اكتمال 365 يوم', volume: 0.6 },
  { id: 'sfx-05b', time: 9.72, kind: 'exit-whoosh', label: 'خروج حلقة السنة', volume: 0.45 },

  // Scene 1: seg-02 (10.0 - 22.2)
  { id: 'sfx-06', time: 10.05, kind: 'whoosh', label: 'فتح نافذة المحرك', volume: 0.65 },
  { id: 'sfx-07', time: 11.2, kind: 'tick', label: 'دخول سطور الكود', volume: 0.5 },
  { id: 'sfx-08', time: 11.9, kind: 'spark', label: 'ظهور المنصات والعملة', volume: 0.56 },
  { id: 'sfx-09', time: 12.9, kind: 'slide', label: 'انطلاق الشخصية', volume: 0.5 },
  { id: 'sfx-10', time: 14.1, kind: 'coin', label: 'التقاط العملة الذهبية', volume: 0.65 },
  { id: 'sfx-11', time: 14.5, kind: 'buzz', label: 'إنذار خطأ برمجي', volume: 0.5 },
  { id: 'sfx-12', time: 15.2, kind: 'zap', label: 'إصلاح الخطأ البرمجي', volume: 0.65 },
  { id: 'sfx-13', time: 16.0, kind: 'spark', label: 'شريط السهر والتعب', volume: 0.48 },
  { id: 'sfx-14', time: 18.6, kind: 'collapse', label: 'خروج نافذة المحرك', volume: 0.52 },
  { id: 'sfx-15', time: 19.05, kind: 'impact', label: 'دخول شاشة النشر للعالم', volume: 0.72 },
  { id: 'sfx-16', time: 19.7, kind: 'chime', label: 'إطلاق اللعبة', volume: 0.58 },
  { id: 'sfx-16b', time: 21.85, kind: 'exit-whoosh', label: 'خروج شاشة النشر', volume: 0.5 },

  // Scene 1: seg-03 (22.2 - 37.5)
  { id: 'sfx-17', time: 22.25, kind: 'glitch', label: 'دخول عداد الصدمة المتسارع 04:39', volume: 0.75 },
  { id: 'sfx-17a', time: 24.3, kind: 'impact', label: 'تثبيت عداد 04:39:00', volume: 0.7 },
  { id: 'sfx-18', time: 25.8, kind: 'pop', label: 'ظهور نافذة استنساخ اللعبة بالذكاء الاصطناعي', volume: 0.65 },
  { id: 'sfx-18b', time: 30.15, kind: 'collapse', label: 'خروج عداد الإنذار', volume: 0.55 },
  { id: 'sfx-19', time: 30.6, kind: 'impact', label: 'دخول بطاقة السنة الكاملة 365 يوم', volume: 0.72 },
  { id: 'sfx-20', time: 33.8, kind: 'glitch', label: 'دخول بطاقة الساعات القليلة ومقارنة السرعة', volume: 0.72 },
  { id: 'sfx-21', time: 37.1, kind: 'exit-whoosh', label: 'خروج بطاقتي المقارنة', volume: 0.52 },

  // Scene 1: seg-04 (37.5 - 51.0)
  { id: 'sfx-22', time: 37.55, kind: 'stamp', label: 'دخول شريط التوقف لكن وقف', volume: 0.72 },
  { id: 'sfx-22a', time: 38.45, kind: 'buzz', label: 'تنبيه: ليس مجرد تقليد أفكار', volume: 0.56 },
  { id: 'sfx-22b', time: 39.6, kind: 'collapse', label: 'خروج تنبيه التوقف', volume: 0.5 },
  { id: 'sfx-23', time: 39.95, kind: 'whoosh', label: 'دخول مخطط تفكيك الهندسة العكسية', volume: 0.66 },
  { id: 'sfx-23a', time: 42.5, kind: 'ping', label: 'موجة قلق الاستوديوهات', volume: 0.62 },
  { id: 'sfx-24', time: 44.8, kind: 'spark', label: 'دخول بطاقة كيف تعمل', volume: 0.55 },
  { id: 'sfx-25', time: 46.5, kind: 'spark', label: 'دخول بطاقة قلق الاستوديوهات', volume: 0.55 },
  { id: 'sfx-26', time: 48.25, kind: 'buzz', label: 'قفل زر عرض الألعاب للجمهور', volume: 0.64 },
  { id: 'sfx-26b', time: 50.65, kind: 'exit-whoosh', label: 'خروج مخطط المقدمة', volume: 0.5 },

  // Scene 2: seg-05 (51.0 - 76.5)
  { id: 'sfx-27', time: 51.05, kind: 'whoosh', label: 'دخول بطاقة القصة الأولى', volume: 0.65 },
  { id: 'sfx-28', time: 52.65, kind: 'pop', label: 'ظهور مارس 2026 وفريا هولمير', volume: 0.62 },
  { id: 'sfx-29', time: 54.8, kind: 'ping', label: 'بدء رفع مقطع فريا هولمير', volume: 0.62 },
  { id: 'sfx-29a', time: 57.8, kind: 'chime', label: 'اكتمال رفع ونشر المقطع', volume: 0.6 },
  { id: 'sfx-29b', time: 59.1, kind: 'collapse', label: 'خروج بطاقة رفع المقطع', volume: 0.52 },
  { id: 'sfx-30', time: 59.45, kind: 'pop', label: 'دخول محاكاة تتريس', volume: 0.65 },
  { id: 'sfx-31', time: 61.5, kind: 'tick', label: 'هبوط القطعة بسرعة', volume: 0.5 },
  { id: 'sfx-32', time: 64.9, kind: 'clack', label: 'استقرار القطعة في مكانها', volume: 0.7 },
  { id: 'sfx-33', time: 65.7, kind: 'whoosh', label: 'دوران لوحة اللعب 90°', volume: 0.68 },
  { id: 'sfx-34', time: 68.4, kind: 'chime', label: 'اكتمال دوران اللوحة 90°', volume: 0.64 },
  { id: 'sfx-35', time: 70.6, kind: 'exit-whoosh', label: 'خروج لوحة تتريس', volume: 0.52 },
  { id: 'sfx-35b', time: 71.05, kind: 'impact', label: 'دخول انفجار المشاهدات والانتشار', volume: 0.7 },
  { id: 'sfx-35c', time: 72.2, kind: 'pop', label: 'ظهور تعليقات الجمهور المطالبة بنسخة', volume: 0.56 },
  { id: 'sfx-35d', time: 76.15, kind: 'collapse', label: 'خروج بطاقة الانتشار', volume: 0.52 },

  // Scene 2: seg-06 (76.5 - 105.0)
  { id: 'sfx-36', time: 76.55, kind: 'whoosh', label: 'دخول لقطة مشاهدة ومسح المقطع', volume: 0.64 },
  { id: 'sfx-36b', time: 79.8, kind: 'zap', label: 'توليد النسخة بأدوات الذكاء الاصطناعي', volume: 0.66 },
  { id: 'sfx-37', time: 83.2, kind: 'glitch', label: 'ظهور النسخة المقلدة بعد 04:39', volume: 0.74 },
  { id: 'sfx-37b', time: 86.45, kind: 'collapse', label: 'خروج مشهد الاستنساخ', volume: 0.52 },
  { id: 'sfx-38', time: 86.9, kind: 'swell', label: 'دخول اقتباس فريا واستيائها', volume: 0.62 },
  { id: 'sfx-38a', time: 89.2, kind: 'clack', label: 'إغلاق زر مشاركة التقدم', volume: 0.6 },
  { id: 'sfx-38b', time: 94.1, kind: 'exit-whoosh', label: 'خروج اقتباس فريا', volume: 0.5 },
  { id: 'sfx-39', time: 94.5, kind: 'clack', label: 'دخول بطاقة الملفات الأصلية', volume: 0.65 },
  { id: 'sfx-40', time: 99.8, kind: 'ping', label: 'دخول بطاقة العرض المرئي', volume: 0.68 },
  { id: 'sfx-40b', time: 104.6, kind: 'collapse', label: 'خروج المقارنة', volume: 0.52 },

  // Scene 3: seg-07 (105.0 - 115.5)
  { id: 'sfx-41', time: 105.05, kind: 'whoosh', label: 'دخول سؤال وصول اللعبة', volume: 0.65 },
  { id: 'sfx-41b', time: 108.15, kind: 'exit-whoosh', label: 'خروج سؤال التمهيد', volume: 0.48 },
  { id: 'sfx-42', time: 108.55, kind: 'pop', label: 'دخول مشروع Godot و Unity', volume: 0.62 },
  { id: 'sfx-43', time: 110.2, kind: 'tick', label: 'دخول ملف player.gd', volume: 0.5 },
  { id: 'sfx-44', time: 111.5, kind: 'tick', label: 'دخول ملف combat.cs', volume: 0.5 },
  { id: 'sfx-45', time: 112.8, kind: 'tick', label: 'دخول ملف world.tscn', volume: 0.5 },
  { id: 'sfx-46', time: 114.0, kind: 'spark', label: 'دخول مجلد الموارد', volume: 0.55 },
  { id: 'sfx-46b', time: 115.15, kind: 'collapse', label: 'خروج نافذة المشروع', volume: 0.5 },

  // Scene 3: seg-08 (115.5 - 126.8)
  { id: 'sfx-47', time: 115.55, kind: 'slide', label: 'دخول قفل المشروع الأصلي', volume: 0.62 },
  { id: 'sfx-48', time: 117.4, kind: 'clack', label: 'دخول حزمة التصدير التنفيذية', volume: 0.65 },
  { id: 'sfx-48b', time: 120.3, kind: 'exit-whoosh', label: 'خروج بطاقتي التصدير', volume: 0.48 },
  { id: 'sfx-49', time: 120.65, kind: 'whoosh', label: 'انطلاق حزمة التصدير للاعب', volume: 0.65 },
  { id: 'sfx-49b', time: 123.4, kind: 'exit-whoosh', label: 'خروج مسار النقل', volume: 0.48 },
  { id: 'sfx-50', time: 123.75, kind: 'impact', label: 'دخول شاشة تشغيل اللاعب', volume: 0.66 },
  { id: 'sfx-51', time: 126.4, kind: 'collapse', label: 'خروج شاشة اللاعب', volume: 0.5 },

  // Scene 3: seg-09 (126.8 - 154.5)
  { id: 'sfx-52', time: 126.85, kind: 'whoosh', label: 'دخول مسار الهندسة العكسية', volume: 0.65 },
  { id: 'sfx-53', time: 128.8, kind: 'spark', label: 'عقدة التصدير والتشغيل', volume: 0.54 },
  { id: 'sfx-54', time: 130.6, kind: 'spark', label: 'عقدة النسخة المنشورة', volume: 0.54 },
  { id: 'sfx-55', time: 132.2, kind: 'swell', label: 'انطلاق السهم العكسي', volume: 0.64 },
  { id: 'sfx-55b', time: 137.4, kind: 'exit-whoosh', label: 'خروج المخطط العكسي', volume: 0.5 },
  { id: 'sfx-56', time: 137.85, kind: 'zap', label: 'دخول ماسح الباينري Hex', volume: 0.65 },
  { id: 'sfx-57', time: 142.8, kind: 'ping', label: 'اكتشاف منطق الحركة واللعب', volume: 0.62 },
  { id: 'sfx-57b', time: 147.0, kind: 'collapse', label: 'خروج ماسح الباينري', volume: 0.52 },
  { id: 'sfx-58', time: 147.45, kind: 'clack', label: 'دخول بطاقة غياب الكود الأصلي', volume: 0.6 },
  { id: 'sfx-59', time: 150.2, kind: 'pop', label: 'دخول خريطة البنية والوظائف', volume: 0.64 },
  { id: 'sfx-60', time: 154.1, kind: 'exit-whoosh', label: 'خروج خريطة الوظائف', volume: 0.5 },

  // Scene 3: seg-10 (154.5 - 166.5)
  { id: 'sfx-61', time: 154.55, kind: 'pop', label: 'دخول أنظمة اللعب', volume: 0.6 },
  { id: 'sfx-62', time: 156.4, kind: 'spark', label: 'دخول الواجهات UI', volume: 0.58 },
  { id: 'sfx-63', time: 157.8, kind: 'spark', label: 'دخول المراحل Levels', volume: 0.58 },
  { id: 'sfx-64', time: 159.4, kind: 'ping', label: 'دخول تفاعل المكونات', volume: 0.64 },
  { id: 'sfx-64b', time: 161.15, kind: 'collapse', label: 'خروج الأنظمة الأربع', volume: 0.52 },
  { id: 'sfx-65', time: 161.55, kind: 'stamp', label: 'دخول تنبيه لكن انتبهوا!', volume: 0.72 },
  { id: 'sfx-66', time: 163.5, kind: 'buzz', label: 'دخول رفض عودة مشروع Godot', volume: 0.62 },
  { id: 'sfx-66b', time: 166.15, kind: 'exit-whoosh', label: 'خروج تنبيه التحذير', volume: 0.5 },

  // Scene 3: seg-11 (166.5 - 180.0)
  { id: 'sfx-67', time: 166.55, kind: 'slide', label: 'دخول مقارنة الكود الأصلي والمستنتج', volume: 0.62 },
  { id: 'sfx-68', time: 169.5, kind: 'tick', label: 'دخول الكود المستنتج', volume: 0.56 },
  { id: 'sfx-68b', time: 172.45, kind: 'exit-whoosh', label: 'خروج مقارنة الكود', volume: 0.5 },
  { id: 'sfx-69', time: 172.85, kind: 'pop', label: 'دخول مقياس البناء والحماية', volume: 0.64 },
  { id: 'sfx-70', time: 174.8, kind: 'spark', label: 'درع التشفير والحماية', volume: 0.6 },
  { id: 'sfx-71', time: 176.8, kind: 'chime', label: 'اكتمال طبقات الحماية', volume: 0.64 },
  { id: 'sfx-71b', time: 179.6, kind: 'collapse', label: 'خروج مقياس الحماية', volume: 0.52 },

  // Scene 4: seg-12 (180.0 - 203.0)
  { id: 'sfx-72', time: 180.05, kind: 'riser', label: 'دخول السؤال الأهم', volume: 0.7 },
  { id: 'sfx-72b', time: 182.9, kind: 'exit-whoosh', label: 'خروج السؤال التمهيدي', volume: 0.48 },
  { id: 'sfx-73', time: 183.25, kind: 'ping', label: 'دخول علاقة الذكاء الاصطناعي', volume: 0.65 },
  { id: 'sfx-73b', time: 186.65, kind: 'exit-whoosh', label: 'خروج بطاقة العلاقة', volume: 0.48 },
  { id: 'sfx-74', time: 187.05, kind: 'clack', label: 'دخول حقبة فريق الخبراء', volume: 0.64 },
  { id: 'sfx-75', time: 189.6, kind: 'tick', label: 'تصاعد عداد الشهور', volume: 0.52 },
  { id: 'sfx-75b', time: 192.4, kind: 'collapse', label: 'خروج بطاقة الماضي', volume: 0.52 },
  { id: 'sfx-76', time: 192.85, kind: 'whoosh', label: 'دخول مسرع الذكاء الاصطناعي', volume: 0.66 },
  { id: 'sfx-77', time: 194.2, kind: 'spark', label: '1. تحليل أجزاء البرنامج', volume: 0.58 },
  { id: 'sfx-78', time: 196.2, kind: 'spark', label: '2. شرح بنية الكود', volume: 0.58 },
  { id: 'sfx-78b', time: 198.1, kind: 'ping', label: '3. فهم بعض الأنظمة', volume: 0.6 },
  { id: 'sfx-79', time: 200.2, kind: 'zap', label: '4. إعادة كتابة وظائف مشابهة', volume: 0.65 },
  { id: 'sfx-79b', time: 202.6, kind: 'exit-whoosh', label: 'خروج نوافذ القدرات الأربع', volume: 0.5 },

  // Scene 4: seg-13 (203.0 - 214.0)
  { id: 'sfx-80', time: 203.05, kind: 'whoosh', label: 'دخول عنوان مسار التحويل', volume: 0.6 },
  { id: 'sfx-81', time: 204.2, kind: 'pop', label: '1. ملفات اللعبة', volume: 0.6 },
  { id: 'sfx-82', time: 206.0, kind: 'pop', label: '2. تحليل بنيتها', volume: 0.62 },
  { id: 'sfx-83', time: 207.8, kind: 'pop', label: '3. فهم الأنظمة', volume: 0.64 },
  { id: 'sfx-84', time: 209.6, kind: 'pop', label: '4. إعادة البناء', volume: 0.66 },
  { id: 'sfx-85', time: 211.4, kind: 'impact', label: '5. نموذج جديد مشابه', volume: 0.72 },
  { id: 'sfx-85b', time: 213.6, kind: 'collapse', label: 'خروج مسار التحويل', volume: 0.52 },

  // Scene 4: seg-14 (214.0 - 228.5)
  { id: 'sfx-86', time: 214.05, kind: 'whoosh', label: 'دخول وهم الزر السحري', volume: 0.62 },
  { id: 'sfx-87', time: 216.8, kind: 'buzz', label: 'رفض زر الاستخراج الفوري', volume: 0.68 },
  { id: 'sfx-87b', time: 220.1, kind: 'collapse', label: 'خروج وهم الزر السحري', volume: 0.5 },
  { id: 'sfx-88', time: 220.65, kind: 'pop', label: 'مرحلة 1: تحليل بشري', volume: 0.58 },
  { id: 'sfx-89', time: 222.5, kind: 'spark', label: 'مرحلة 2: تجارب واختبارات', volume: 0.58 },
  { id: 'sfx-89b', time: 224.4, kind: 'zap', label: 'مرحلة 3: إعادة برمجة', volume: 0.6 },
  { id: 'sfx-90', time: 226.2, kind: 'buzz', label: 'مرحلة 4: قد تفشل أحيانًا', volume: 0.54 },
  { id: 'sfx-90b', time: 228.1, kind: 'exit-whoosh', label: 'خروج مراحل العمل البشري', volume: 0.5 },

  // Scene 4: seg-15 (228.5 - 246.5)
  { id: 'sfx-91', time: 228.55, kind: 'slide', label: 'دخول سباق تقليص الوقت والجهد', volume: 0.64 },
  { id: 'sfx-92', time: 231.5, kind: 'swell', label: 'انكماش شريط الجهد -85%', volume: 0.66 },
  { id: 'sfx-92b', time: 235.1, kind: 'exit-whoosh', label: 'خروج سباق الجهد', volume: 0.5 },
  { id: 'sfx-93', time: 235.55, kind: 'pop', label: 'دخول بطاقة الفريق المتخصص والوقت الطويل', volume: 0.64 },
  { id: 'sfx-94', time: 238.4, kind: 'whoosh', label: 'تحول المسار لأدوات حديثة', volume: 0.64 },
  { id: 'sfx-94a', time: 240.1, kind: 'ping', label: 'هبوط حاجز الخبرة: خبرة أقل', volume: 0.66 },
  { id: 'sfx-94b', time: 242.1, kind: 'collapse', label: 'خروج تحول الفريق والأدوات', volume: 0.5 },
  { id: 'sfx-95', time: 242.55, kind: 'swell', label: 'دخول بطاقة قصة تثبت الخطر', volume: 0.62 },
  { id: 'sfx-95b', time: 246.1, kind: 'exit-whoosh', label: 'خروج التمهيد للقصة', volume: 0.5 },

  // Scene 5: seg-16 (246.5 - 262.5)
  { id: 'sfx-96', time: 246.55, kind: 'impact', label: 'دخول خبر أكتوبر 2026 Digital Sun', volume: 0.74 },
  { id: 'sfx-97', time: 247.8, kind: 'spark', label: 'ظهور بطاقة استوديو Digital Sun', volume: 0.6 },
  { id: 'sfx-97a', time: 249.3, kind: 'pop', label: 'ظهور لعبة Moonlighter الشهيرة', volume: 0.6 },
  { id: 'sfx-97b', time: 250.9, kind: 'collapse', label: 'خروج بطاقة الاستوديو', volume: 0.5 },
  { id: 'sfx-98', time: 251.25, kind: 'ping', label: 'دخول بطاقة لعبة ReVamp', volume: 0.65 },
  { id: 'sfx-99', time: 252.6, kind: 'pop', label: 'ظهور ونقر زر التجربة العامة', volume: 0.62 },
  { id: 'sfx-99b', time: 254.5, kind: 'exit-whoosh', label: 'خروج بطاقة ReVamp', volume: 0.5 },
  { id: 'sfx-100', time: 254.85, kind: 'slide', label: 'دخول دورة تحميل اللاعبين', volume: 0.62 },
  { id: 'sfx-100a', time: 256.5, kind: 'pop', label: 'مرحلة تجربة اللعب والاختبار', volume: 0.58 },
  { id: 'sfx-101', time: 258.0, kind: 'chime', label: 'إرسال الملاحظات للاستوديو', volume: 0.62 },
  { id: 'sfx-101b', time: 262.1, kind: 'exit-whoosh', label: 'خروج دورة الملاحظات', volume: 0.5 },

  // Scene 5: seg-17 (262.5 - 282.2)
  { id: 'sfx-102', time: 262.55, kind: 'whoosh', label: 'ظهور بطاقة التجربة العامة', volume: 0.6 },
  { id: 'sfx-102a', time: 263.1, kind: 'stamp', label: 'ختم تغيير الخطة CANCELLED', volume: 0.78 },
  { id: 'sfx-102b', time: 264.95, kind: 'collapse', label: 'خروج ختم تغيير الخطة', volume: 0.5 },
  { id: 'sfx-103', time: 265.25, kind: 'chime', label: 'دخول واجهة مجتمع Discord', volume: 0.68 },
  { id: 'sfx-104', time: 266.2, kind: 'pop', label: 'دخول رسالة المطور Digital Sun', volume: 0.58 },
  { id: 'sfx-105', time: 267.6, kind: 'pop', label: 'دخول رسالة المختبر الأول', volume: 0.56 },
  { id: 'sfx-106', time: 269.0, kind: 'pop', label: 'دخول رسالة المختبر الثاني', volume: 0.56 },
  { id: 'sfx-107', time: 270.0, kind: 'tick', label: 'مؤشر الكتابة الحية', volume: 0.45 },
  { id: 'sfx-108', time: 270.65, kind: 'zap', label: 'قفل وإغلاق واجهة Discord بسلاسة', volume: 0.66 },
  { id: 'sfx-109', time: 271.65, kind: 'whoosh', label: 'دخول سؤال طيب ليش وسلسلة القلق', volume: 0.64 },
  { id: 'sfx-110', time: 273.2, kind: 'pop', label: 'خطوة 1: تحليل اللعبة بالهندسة العكسية', volume: 0.6 },
  { id: 'sfx-111', time: 275.8, kind: 'glitch', label: 'خطوة 2: إعادة البناء بالذكاء الاصطناعي', volume: 0.68 },
  { id: 'sfx-112', time: 278.4, kind: 'buzz', label: 'خطوة 3: نشر نسخة مقلدة', volume: 0.68 },
  { id: 'sfx-112a', time: 280.0, kind: 'ping', label: 'سباق النسخة المقلدة قبل صدور الأصلية', volume: 0.64 },
  { id: 'sfx-112b', time: 281.8, kind: 'collapse', label: 'خروج سلسلة الخطر', volume: 0.52 },

  // Scene 5: seg-18 (282.2 - 312.2)
  { id: 'sfx-113', time: 282.25, kind: 'whoosh', label: 'دخول معضلة الاستوديوهات المستقلة', volume: 0.65 },
  { id: 'sfx-113a', time: 283.6, kind: 'spark', label: 'تشغيل رادار اكتشاف الأخطاء', volume: 0.56 },
  { id: 'sfx-114', time: 285.4, kind: 'ping', label: 'رصد الأخطاء بواسطة اللاعبين', volume: 0.62 },
  { id: 'sfx-114b', time: 288.95, kind: 'exit-whoosh', label: 'خروج رادار اكتشاف الأخطاء', volume: 0.5 },
  { id: 'sfx-115', time: 289.25, kind: 'glitch', label: 'دخول ثغرة النسخة القابلة للتنزيل', volume: 0.66 },
  { id: 'sfx-116', time: 293.4, kind: 'buzz', label: 'تحذير استخراج وتحليل الملفات', volume: 0.6 },
  { id: 'sfx-116b', time: 296.75, kind: 'collapse', label: 'خروج بطاقة الثغرة', volume: 0.5 },
  { id: 'sfx-117', time: 297.25, kind: 'impact', label: 'دخول قاعدة وعمود الميزان', volume: 0.72 },
  { id: 'sfx-118', time: 299.8, kind: 'pop', label: 'دخول كفة توسيع التجربة', volume: 0.62 },
  { id: 'sfx-119', time: 303.6, kind: 'ping', label: 'دخول كفة تقليل الوصول والحماية', volume: 0.65 },
  { id: 'sfx-120', time: 308.0, kind: 'swell', label: 'توازن الخيار الصعب', volume: 0.58 },
  { id: 'sfx-120b', time: 311.75, kind: 'exit-whoosh', label: 'خروج الميزان', volume: 0.52 },

  // Scene 6: seg-19 (312.2 - 333.8)
  { id: 'sfx-121', time: 312.25, kind: 'whoosh', label: 'دخول سؤال هل هو عدو للمبرمجين', volume: 0.65 },
  { id: 'sfx-122', time: 314.8, kind: 'impact', label: 'دخول الإجابة الحاسمة: لا!', volume: 0.7 },
  { id: 'sfx-122b', time: 316.7, kind: 'collapse', label: 'خروج بطاقة السؤال', volume: 0.5 },
  { id: 'sfx-123', time: 317.05, kind: 'chime', label: 'دخول بطاقة المطور المبدع', volume: 0.62 },
  { id: 'sfx-124', time: 321.2, kind: 'buzz', label: 'دخول بطاقة إعادة الإنتاج دون إذن', volume: 0.64 },
  { id: 'sfx-124b', time: 325.35, kind: 'exit-whoosh', label: 'خروج بطاقتي المقارنة', volume: 0.5 },
  { id: 'sfx-125', time: 325.8, kind: 'pop', label: 'دخول درع حقوق الملكية', volume: 0.62 },
  { id: 'sfx-126', time: 329.2, kind: 'stamp', label: 'ظهور تحذير حقوق الملكية الفكرية', volume: 0.7 },
  { id: 'sfx-126b', time: 333.4, kind: 'collapse', label: 'خروج درع الحقوق', volume: 0.5 },

  // Scene 6: seg-20 (333.8 - 363.2)
  { id: 'sfx-127', time: 333.85, kind: 'slide', label: 'دخول Anthropic Claude Code', volume: 0.68 },
  { id: 'sfx-128', time: 337.0, kind: 'pop', label: 'ظهور قاعدة منع الاستنساخ', volume: 0.62 },
  { id: 'sfx-128b', time: 339.75, kind: 'exit-whoosh', label: 'خروج بطاقة Claude Code', volume: 0.48 },
  { id: 'sfx-129', time: 340.05, kind: 'buzz', label: 'دخول حظر النسخة باسم جديد', volume: 0.68 },
  { id: 'sfx-129b', time: 342.45, kind: 'collapse', label: 'خروج بطاقة الحظر', volume: 0.5 },
  { id: 'sfx-130', time: 342.85, kind: 'chime', label: 'دخول بطاقة حماية الألعاب الأصلية', volume: 0.64 },
  { id: 'sfx-131', time: 347.8, kind: 'ping', label: 'دخول بطاقة الألعاب المستوحاة', volume: 0.64 },
  { id: 'sfx-131b', time: 352.1, kind: 'exit-whoosh', label: 'خروج بطاقتي التوازن', volume: 0.5 },
  { id: 'sfx-132', time: 352.55, kind: 'swell', label: 'دخول معادلة الإبداع بأمان', volume: 0.65 },
  { id: 'sfx-133', time: 358.2, kind: 'spark', label: 'ظهور شرط عدم نسخ الآخرين', volume: 0.6 },
  { id: 'sfx-133b', time: 362.75, kind: 'collapse', label: 'خروج معادلة التوازن', volume: 0.52 },

  // Scene 7: seg-21 (363.2 - 377.2)
  { id: 'sfx-134', time: 363.25, kind: 'swell', label: 'دخول منظومة الأدوات الذهبية', volume: 0.7 },
  { id: 'sfx-134a', time: 365.4, kind: 'spark', label: 'تفعيل عقد الإبداع الأربع', volume: 0.58 },
  { id: 'sfx-134b', time: 367.9, kind: 'exit-whoosh', label: 'خروج منظومة الأدوات', volume: 0.5 },
  { id: 'sfx-135', time: 368.25, kind: 'pop', label: 'دخول عدسة حيادية التقنية', volume: 0.62 },
  { id: 'sfx-135b', time: 371.9, kind: 'exit-whoosh', label: 'خروج عدسة الحياد', volume: 0.48 },
  { id: 'sfx-136', time: 372.25, kind: 'impact', label: 'دخول مواجهة حماية تعب المطور', volume: 0.72 },
  { id: 'sfx-136a', time: 373.8, kind: 'stamp', label: 'قفل الخط الأحمر ضد الاستغلال', volume: 0.72 },
  { id: 'sfx-136b', time: 376.8, kind: 'collapse', label: 'خروج مشهد الخط الأحمر', volume: 0.5 },

  // Scene 7: seg-22 (377.2 - 394.18)
  { id: 'sfx-137', time: 377.25, kind: 'ping', label: 'دخول ساحة سؤال النقاش', volume: 0.65 },
  { id: 'sfx-138', time: 379.0, kind: 'pop', label: 'خيار 1: تطور طبيعي', volume: 0.64 },
  { id: 'sfx-139', time: 381.4, kind: 'pop', label: 'خيار 2: تهديد للمستقلين', volume: 0.64 },
  { id: 'sfx-139b', time: 384.1, kind: 'collapse', label: 'خروج بطاقات التصويت', volume: 0.52 },
  { id: 'sfx-140', time: 384.55, kind: 'ping', label: 'دخول واجهة يوتيوب والتعليقات', volume: 0.68 },
  { id: 'sfx-141', time: 385.1, kind: 'tick', label: 'كتابة التعليق الحي', volume: 0.44 },
  { id: 'sfx-142', time: 385.6, kind: 'spark', label: 'دخول تعليق متابع 1', volume: 0.55 },
  { id: 'sfx-143', time: 386.6, kind: 'spark', label: 'دخول تعليق متابع 2', volume: 0.55 },
  { id: 'sfx-144', time: 387.85, kind: 'slide', label: 'خروج التعليقات بانسيابية', volume: 0.6 },
  { id: 'sfx-145', time: 388.95, kind: 'chime', label: 'دخول السلام عليكم ورحمة الله وبركاته', volume: 0.72 },
  { id: 'sfx-146', time: 391.85, kind: 'swell', label: 'خروج وإغلاق تدريجي بشاشة سوداء', volume: 0.52 },
];

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
