/**
 * «مساعد» — every name, title and string of the internal assistant lives here, so the team can rename it in one place.
 * Nothing in this file is fetched or sent anywhere.
 */

/** Placeholder product name. Rename here only. */
export const MUSAED_NAME = 'مساعد'

export const MUSAED_CONFIG = {
  name: MUSAED_NAME,
  title: MUSAED_NAME,
  /** Short line under the title in the panel header. */
  tagline: 'مساعد داخلي لفريق المنصة',
  description: 'اسأل عن عملك في المنصة بلغة بسيطة، وأجيبك من البيانات المسموح لك بالاطلاع عليها فقط.',

  welcomeTitle: `مرحبًا، أنا ${MUSAED_NAME}`,

  /** Synthetic-data label: shown on every reply whose `synthetic` is true, and in the welcome notice. */
  syntheticLabel: 'بيانات تجريبية',
  welcomeNotice: 'هذه نسخة تجريبية: الإجابات والمصادر أمثلة مولّدة محليًا، وليست من بيانات المنصة الحقيقية.',

  launcher: {
    openLabel: `فتح ${MUSAED_NAME}`,
    closeLabel: `إغلاق ${MUSAED_NAME}`,
  },

  panel: {
    closeLabel: 'إغلاق',
    newConversationLabel: 'محادثة جديدة',
    logLabel: `محادثة ${MUSAED_NAME}`,
    suggestionsTitle: 'أسئلة مقترحة لهذا القسم',
    sectionPrefix: 'القسم الحالي:',
  },

  composer: {
    label: `اكتب سؤالك إلى ${MUSAED_NAME}`,
    placeholder: 'اكتب سؤالك هنا…',
    /** Rendered as «Enter للإرسال، Shift + Enter لسطر جديد» with the key names isolated LTR (no bidi reordering). */
    hintSend: 'للإرسال،',
    hintNewline: 'لسطر جديد',
    sendLabel: 'إرسال',
  },

  states: {
    sending: 'جارٍ الإرسال…',
    typing: `${MUSAED_NAME} يبحث…`,
    userLabel: 'أنت',
    assistantLabel: MUSAED_NAME,
    sourcesTitle: 'المصادر',
    /** Phase 1: sources are examples, never links. */
    sourceExampleTag: 'مثال',
    noAnswerHint: 'جرّب صياغة السؤال بطريقة أخرى أو أكثر تحديدًا، أو اطلب المساعدة من فريق الدعم عبر تذكرة جديدة.',
    connectionError: `تعذّر الوصول إلى ${MUSAED_NAME}. تحقّق من اتصالك ثم أعد المحاولة.`,
    cancelled: 'أُلغي الطلب قبل وصول الإجابة.',
    retryLabel: 'إعادة المحاولة',
    refusalSuggestionLead: 'يمكنك مثلًا أن تسأل:',
  },
} as const

/**
 * The uniform refusal. The UI renders THIS constant for every `refused` reply, whatever text a server sends: one sentence
 * that never confirms or denies that a record exists. An in-scope suggestion (from the current section) follows it.
 */
export const MUSAED_REFUSAL_TEXT = 'لا أستطيع الوصول إلى هذه المعلومة ضمن صلاحياتك.'

/** At most this many earlier messages (user + assistant, text only) travel with a question. */
export const MUSAED_HISTORY_LIMIT = 6

/** The permission the server will grant (phase 2). Until it does, nobody sees «مساعد» in production. */
export const MUSAED_PERMISSION = 'assistant.use'

/** After this long without a reply, the "sending" state turns into the typing indicator. */
export const MUSAED_TYPING_DELAY_MS = 250

/** Section labels and suggested questions (sections.ts maps routes to these keys). */
export const MUSAED_SECTIONS = {
  marketing: {
    label: 'التسويق',
    questions: [
      'ما الحملات التي تنتظر الاعتماد هذا الأسبوع؟',
      'لخّص نتائج آخر حملة نشرناها.',
      'ما المواد التسويقية الجاهزة للبرنامج القادم؟',
      'ما المنشورات المجدولة للأيام السبعة القادمة؟',
    ],
  },
  tasks: {
    label: 'المهام والعمليات',
    questions: [
      'ما المهام المتأخرة في قسمي؟',
      'ما المهام التي تنتظر اعتمادي؟',
      'لخّص ما أُنجز في لوحة التشغيل هذا الأسبوع.',
      'كيف أسند مهمة جديدة إلى عضو في الفريق؟',
    ],
  },
  tickets: {
    label: 'التذاكر والدعم',
    questions: [
      'ما التذاكر المفتوحة المسندة إليّ؟',
      'ما التذاكر التي تجاوزت وقت الحل المتوقع؟',
      'ما خطوات مراجعة تذكرة قبل اعتمادها للنشر؟',
    ],
  },
  finance: {
    label: 'المالية',
    questions: [
      'ما الطلبات المالية التي تنتظر المراجعة؟',
      'لخّص إيرادات هذا الشهر حسب البرنامج.',
      'ما المدفوعات التي تحتاج إلى مطابقة؟',
      'كيف أسجّل مصروفًا جديدًا لقسم؟',
    ],
  },
  hr: {
    label: 'الموارد البشرية والتطوع',
    questions: [
      'كم طلب تطوع جديد وصل هذا الأسبوع؟',
      'ما خطوات تهيئة عضو جديد في الفريق؟',
      'ما طلبات اعتماد النقاط المعلّقة؟',
      'ما الفرص التطوعية المفتوحة حاليًا؟',
    ],
  },
  programs: {
    label: 'البرامج والتعلّم',
    questions: [
      'ما البرامج التي تبدأ خلال الأسبوعين القادمين؟',
      'ما الورش التي تنتظر الاعتماد؟',
      'لخّص نسب الحضور في آخر برنامج.',
      'كيف أنشئ مسارًا تعليميًا جديدًا؟',
    ],
  },
  quality: {
    label: 'الجودة',
    questions: [
      'ما الإجراءات التصحيحية المفتوحة؟',
      'لخّص آخر تقرير جودة.',
      'ما المراجعات المجدولة لهذا الشهر؟',
    ],
  },
  general: {
    label: 'عام',
    questions: [
      'ماذا يمكنك أن تفعل لي؟',
      'ما أهم ما ينتظرني اليوم؟',
      'أين أجد صفحة إعدادات الإشعارات؟',
      'كيف أرفع تذكرة دعم فني؟',
    ],
  },
} as const satisfies Record<string, { label: string; questions: readonly string[] }>

export type MusaedKnownSection = keyof typeof MUSAED_SECTIONS
