/**
 * Public marketing copy — structured for future locales (ar / en / nl).
 * Pages should import from here instead of duplicating long Arabic strings.
 */

export type Locale = 'ar' | 'en' | 'nl'

export type LocalizedString = {
  ar: string
  en?: string
  nl?: string
}

export function t(entry: LocalizedString, locale: Locale = 'ar'): string {
  if (locale === 'en' && entry.en) return entry.en
  if (locale === 'nl' && entry.nl) return entry.nl
  return entry.ar
}

/** Short tagline used on Home hero — required copy from brief */

/** Short tagline used on Home hero — required copy from brief */
export const homeIdentityLead: LocalizedString = {
  ar: 'EMC هي منصة تعليمية ومهنية متكاملة تساعد الطلاب، والمهاجرين، والمهنيين، والباحثين عن التطوير على بناء مسار أكاديمي ومهني أقوى من خلال الدورات، الاستشارات، التدريب، الشراكات، والتوجيه العملي.',
  en: 'EMC is an integrated educational and professional platform that helps students, migrants, professionals, and lifelong learners build stronger academic and career paths through courses, consultations, training, partnerships, and practical guidance.',
  nl: 'EMC is een geïntegreerd educatief en professioneel platform dat studenten, migranten, professionals en mensen die zich verder willen ontwikkelen helpt sterkere academische en professionele trajecten op te bouwen via cursussen, advies, trainingen, samenwerkingen en praktische begeleiding.',
}

export const aboutPlatformLead: LocalizedString = {
  ar: 'EMC ليست مجرد موقع دورات، بل منصة تعليمية وتطويرية تهدف إلى تمكين الأفراد من خلال التعليم، المهارات، الذكاء الاصطناعي، التحول الرقمي، وبناء المسارات المهنية والأكاديمية.',
  en: 'EMC is more than just a course website. It is an educational and development platform designed to empower individuals through education, skills development, artificial intelligence, digital transformation, and the creation of academic and professional pathways.',
  nl: 'EMC is meer dan alleen een website met cursussen. Het is een educatief en ontwikkelingsplatform dat mensen wil versterken door middel van onderwijs, vaardighedenontwikkeling, kunstmatige intelligentie, digitale transformatie en het opbouwen van academische en professionele trajecten.',
}

export const volunteerLead: LocalizedString = {
  ar: 'التطوع في EMC ليس مجرد مساهمة وقت، بل فرصة لبناء خبرة، تطوير مهارات، والمشاركة في صناعة أثر تعليمي ومجتمعي حقيقي.',
  en: 'Volunteering at EMC is more than giving your time. It is an opportunity to gain experience, develop skills, and contribute to meaningful educational and community impact.',
  nl: 'Vrijwilligerswerk bij EMC is meer dan alleen tijd beschikbaar stellen. Het is een kans om ervaring op te doen, vaardigheden te ontwikkelen en bij te dragen aan een betekenisvolle educatieve en maatschappelijke impact.',
}

/** 12 EMC themes — titles & copy for /tracks (and home preview) */
export type PublicTheme = {
  id: string
  icon: string
  title: LocalizedString
  shortDescription: LocalizedString
  bullets: LocalizedString[]
  suggestedPrograms: LocalizedString[]
}


export const themes12: PublicTheme[] = [
  {
    id: 'academic-paths',
    icon: 'GraduationCap',
    title: {
      ar: 'المسارات الأكاديمية',
      en: 'Academic Pathways',
      nl: 'Academische Trajecten',
    },
    shortDescription: {
      ar: 'تخطيط واضح يربط بين الدراسة والعمل عبر إرشاد عملي وبرامج موجهة.',
      en: 'Clear planning that connects education with work through practical guidance and focused programs.',
      nl: 'Een helder plan dat onderwijs en werk met elkaar verbindt via praktische begeleiding en gerichte programma’s.',
    },
    bullets: [
      {
        ar: 'توجيه للقبول والتخصص والانتقال المهني',
        en: 'Guidance on admissions, choosing a field of study, and career transitions',
        nl: 'Begeleiding bij toelating, studiekeuze en loopbaanveranderingen',
      },
      {
        ar: 'ورش لبناء ملفات التقديم والخطة الدراسية',
        en: 'Workshops on preparing application portfolios and study plans',
        nl: 'Workshops voor het samenstellen van sollicitatie- en aanmeldingsdossiers en studieplannen',
      },
      {
        ar: 'مسارات تدريبية تدعم أهدافك طويلة المدى',
        en: 'Learning pathways that support your long-term goals',
        nl: 'Leertrajecten die je langetermijndoelen ondersteunen',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'ورشة خطة المسار الأكاديمي',
        en: 'Academic Pathway Planning Workshop',
        nl: 'Workshop Academische Trajectplanning',
      },
      {
        ar: 'برنامج الإرشاد المهني',
        en: 'Career Guidance Program',
        nl: 'Loopbaanbegeleidingsprogramma',
      },
    ],
  },
  {
    id: 'international-learning',
    icon: 'Globe2',
    title: {
      ar: 'التعلّم العالمي',
      en: 'Global Learning',
      nl: 'Wereldwijd Leren',
    },
    shortDescription: {
      ar: 'تجارب تعلم تربطك ببيئات متعددة وتوسّع أفقك المعرفي والثقافي.',
      en: 'Learning experiences that connect you with diverse environments and broaden your intellectual and cultural horizons.',
      nl: 'Leerervaringen die je verbinden met verschillende omgevingen en je kennis en culturele horizon verbreden.',
    },
    bullets: [
      {
        ar: 'تعريف بفرص الدراسة والتدريب الدولي',
        en: 'Introduction to international study and training opportunities',
        nl: 'Kennismaking met internationale studie- en opleidingsmogelijkheden',
      },
      {
        ar: 'مهارات التواصل عبر الثقافات',
        en: 'Intercultural communication skills',
        nl: 'Interculturele communicatievaardigheden',
      },
      {
        ar: 'شبكات تعلم ومجتمعات مهنية',
        en: 'Learning networks and professional communities',
        nl: 'Leernetwerken en professionele gemeenschappen',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'ورشة التعلم بين الثقافات',
        en: 'Intercultural Learning Workshop',
        nl: 'Workshop Intercultureel Leren',
      },
      {
        ar: 'برنامج التوجيه الدولي',
        en: 'International Mentoring Program',
        nl: 'Internationaal Begeleidingsprogramma',
      },
    ],
  },
  {
    id: 'language-institute',
    icon: 'Languages',
    title: {
      ar: 'معهد اللغات',
      en: 'Language Institute',
      nl: 'Taleninstituut',
    },
    shortDescription: {
      ar: 'تعلم لغات بأسلوب تطبيقي يدعم الدراسة والعمل والحياة اليومية.',
      en: 'Learn languages through a practical approach that supports education, work, and everyday life.',
      nl: 'Leer talen op een praktische manier die studie, werk en het dagelijks leven ondersteunt.',
    },
    bullets: [
      {
        ar: 'مسارات مستويات من الأساس إلى الاحتراف',
        en: 'Level-based pathways from beginner to advanced',
        nl: 'Niveautrajecten van beginner tot gevorderd',
      },
      {
        ar: 'تركيز على المحادثة والكتابة الأكاديمية',
        en: 'A focus on conversation and academic writing',
        nl: 'Focus op conversatie en academisch schrijven',
      },
      {
        ar: 'دعم للمهاجرين والطلاب الدوليين',
        en: 'Support for migrants and international students',
        nl: 'Ondersteuning voor migranten en internationale studenten',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'دورة المحادثة المكثفة',
        en: 'Intensive Conversation Course',
        nl: 'Intensieve Conversatiecursus',
      },
      {
        ar: 'ورشة الكتابة الأكاديمية',
        en: 'Academic Writing Workshop',
        nl: 'Workshop Academisch Schrijven',
      },
    ],
  },
  {
    id: 'ai-digital',
    icon: 'Brain',
    title: {
      ar: 'الذكاء الاصطناعي والتمكين الرقمي',
      en: 'Artificial Intelligence and Digital Empowerment',
      nl: 'Kunstmatige Intelligentie en Digitale Empowerment',
    },
    shortDescription: {
      ar: 'أساسيات وتطبيقات عملية للذكاء الاصطناعي والأدوات الرقمية في العمل والتعلم.',
      en: 'Practical foundations and applications of artificial intelligence and digital tools in work and learning.',
      nl: 'Praktische basiskennis en toepassingen van kunstmatige intelligentie en digitale hulpmiddelen voor werk en leren.',
    },
    bullets: [
      {
        ar: 'مفاهيم واضحة دون تعقيد غير ضروري',
        en: 'Clear concepts without unnecessary complexity',
        nl: 'Heldere concepten zonder onnodige complexiteit',
      },
      {
        ar: 'مشاريع تطبيقية مناسبة للمبتدئين',
        en: 'Practical projects suitable for beginners',
        nl: 'Praktische projecten die geschikt zijn voor beginners',
      },
      {
        ar: 'أخلاقيات الاستخدام والخصوصية',
        en: 'Ethics of use and privacy',
        nl: 'Ethisch gebruik en privacy',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'مقدمة في الذكاء الاصطناعي التطبيقي',
        en: 'Introduction to Applied Artificial Intelligence',
        nl: 'Inleiding tot Toegepaste Kunstmatige Intelligentie',
      },
      {
        ar: 'ورشة الأتمتة الذكية',
        en: 'Smart Automation Workshop',
        nl: 'Workshop Slimme Automatisering',
      },
    ],
  },
  {
    id: 'skills-career',
    icon: 'Briefcase',
    title: {
      ar: 'المهارات والتطوير المهني',
      en: 'Skills and Career Development',
      nl: 'Vaardigheden en Loopbaanontwikkeling',
    },
    shortDescription: {
      ar: 'تطوير كفاءات سوق العمل من التواصل إلى إدارة المشاريع.',
      en: 'Developing workplace competencies, from communication to project management.',
      nl: 'Het ontwikkelen van vaardigheden voor de arbeidsmarkt, van communicatie tot projectmanagement.',
    },
    bullets: [
      {
        ar: 'سيرة ذاتية ومقابلات وعرض للخبرة',
        en: 'CV writing, interview preparation, and presenting your experience',
        nl: 'Een cv opstellen, sollicitatiegesprekken voorbereiden en je ervaring presenteren',
      },
      {
        ar: 'مهارات العرض والتفاوض',
        en: 'Presentation and negotiation skills',
        nl: 'Presentatie- en onderhandelingsvaardigheden',
      },
      {
        ar: 'خطط تطوير مهني قابلة للتنفيذ',
        en: 'Actionable career development plans',
        nl: 'Praktisch uitvoerbare loopbaanontwikkelingsplannen',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'ورشة المقابلة المهنية',
        en: 'Job Interview Workshop',
        nl: 'Workshop Sollicitatiegesprekken',
      },
      {
        ar: 'برنامج المهارات الناعمة',
        en: 'Soft Skills Program',
        nl: 'Programma Sociale Vaardigheden',
      },
    ],
  },
  {
    id: 'leadership-ruwad',
    icon: 'Rocket',
    title: {
      ar: 'القيادة (روّاد)',
      en: 'Leadership (Ruwad)',
      nl: 'Leiderschap (Ruwad)',
    },
    shortDescription: {
      ar: 'بناء عقلية المبادرة، التخطيط، وتنمية المشاريع والفرق.',
      en: 'Building an entrepreneurial mindset, planning capabilities, and the ability to develop projects and teams.',
      nl: 'Het ontwikkelen van een ondernemende mentaliteit, planningsvaardigheden en het vermogen om projecten en teams te ontwikkelen.',
    },
    bullets: [
      {
        ar: 'أساسيات نموذج العمل والقيمة',
        en: 'Fundamentals of business models and value creation',
        nl: 'De basis van bedrijfsmodellen en waardecreatie',
      },
      {
        ar: 'مهارات القيادة في بيئات متغيرة',
        en: 'Leadership skills in changing environments',
        nl: 'Leiderschapsvaardigheden in veranderende omgevingen',
      },
      {
        ar: 'جلسات إرشاد جماعي وفردي حسب البرنامج',
        en: 'Group and individual mentoring sessions, depending on the program',
        nl: 'Groeps- en individuele begeleidingssessies, afhankelijk van het programma',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'ورشة رواد أساسيات ريادة الأعمال',
        en: 'Ruwad: Entrepreneurship Fundamentals Workshop',
        nl: 'Ruwad: Workshop Basisprincipes van Ondernemerschap',
      },
      {
        ar: 'برنامج القيادة الخدمية',
        en: 'Servant Leadership Program',
        nl: 'Programma Dienend Leiderschap',
      },
    ],
  },
  {
    id: 'awareness-knowledge',
    icon: 'Lightbulb',
    title: {
      ar: 'الوعي والمعرفة',
      en: 'Awareness and Knowledge',
      nl: 'Bewustzijn en Kennis',
    },
    shortDescription: {
      ar: 'مساحات للتفكير النقدي، المعرفة العامة، والحوار البنّاء.',
      en: 'Spaces for critical thinking, general knowledge, and constructive dialogue.',
      nl: 'Ruimte voor kritisch denken, algemene kennis en een constructieve dialoog.',
    },
    bullets: [
      {
        ar: 'مواضيع معرفية تدعم النضج الفكري',
        en: 'Knowledge-based topics that encourage intellectual maturity',
        nl: 'Kennisgerichte onderwerpen die intellectuele ontwikkeling stimuleren',
      },
      {
        ar: 'نقاشات موجهة باحترام للاختلاف',
        en: 'Guided discussions that respect different perspectives',
        nl: 'Begeleide gesprekken waarin verschillende standpunten worden gerespecteerd',
      },
      {
        ar: 'موارد للقراءة والمتابعة الذاتية',
        en: 'Resources for reading and independent learning',
        nl: 'Bronnen voor lezen en zelfstandig leren',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'سلسلة جلسات الوعي المعرفي',
        en: 'Knowledge and Awareness Sessions Series',
        nl: 'Reeks Sessies over Kennis en Bewustzijn',
      },
      {
        ar: 'ورشة التفكير النقدي',
        en: 'Critical Thinking Workshop',
        nl: 'Workshop Kritisch Denken',
      },
    ],
  },
  {
    id: 'mental-health',
    icon: 'HeartPulse',
    title: {
      ar: 'الرفاه',
      en: 'Well-being',
      nl: 'Welzijn',
    },
    shortDescription: {
      ar: 'دعم وقائي وتثقيفي للتوازن، العناية الذاتية، وجودة الحياة اليومية.',
      en: 'Preventive support and educational resources for balance, self-care, and everyday quality of life.',
      nl: 'Preventieve ondersteuning en voorlichting over balans, zelfzorg en de kwaliteit van het dagelijks leven.',
    },
    bullets: [
      {
        ar: 'مبادئ العناية الذاتية والحدود الصحية',
        en: 'Principles of self-care and healthy boundaries',
        nl: 'Principes van zelfzorg en gezonde grenzen',
      },
      {
        ar: 'إدارة الضغط والقلق في مراحل الانتقال',
        en: 'Managing stress and anxiety during periods of transition',
        nl: 'Omgaan met stress en angst tijdens overgangsperioden',
      },
      {
        ar: 'توجيه للحصول على دعم متخصص عند الحاجة',
        en: 'Guidance on accessing professional support when needed',
        nl: 'Begeleiding bij het vinden van professionele ondersteuning wanneer dat nodig is',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'ورشة التوازن النفسي',
        en: 'Psychological Well-being Workshop',
        nl: 'Workshop Psychologisch Welzijn',
      },
      {
        ar: 'جلسة تثقيفية عن المرونة',
        en: 'Educational Session on Resilience',
        nl: 'Voorlichtingssessie over Veerkracht',
      },
    ],
  },
  {
    id: 'financial-literacy',
    icon: 'Wallet',
    title: {
      ar: 'الوعي المالي',
      en: 'Financial Literacy',
      nl: 'Financiële Geletterdheid',
    },
    shortDescription: {
      ar: 'مفاهيم مالية عملية للتخطيط، الادخار، وفهم الخيارات.',
      en: 'Practical financial concepts for planning, saving, and understanding available options.',
      nl: 'Praktische financiële kennis over plannen, sparen en het begrijpen van beschikbare mogelijkheden.',
    },
    bullets: [
      {
        ar: 'ميزانية شخصية بسيطة وقابلة للاستمرار',
        en: 'A simple and sustainable personal budget',
        nl: 'Een eenvoudig en duurzaam persoonlijk budget',
      },
      {
        ar: 'مقدمة في الائتمان والمخاطر',
        en: 'An introduction to credit and financial risks',
        nl: 'Een introductie tot krediet en financiële risico’s',
      },
      {
        ar: 'قراءة واقعية لخيارات الاستثمار المبسطة',
        en: 'A realistic understanding of basic investment options',
        nl: 'Een realistisch inzicht in eenvoudige beleggingsmogelijkheden',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'ورشة الميزانية الشخصية',
        en: 'Personal Budgeting Workshop',
        nl: 'Workshop Persoonlijk Budgetteren',
      },
      {
        ar: 'برنامج الوعي المالي للمبتدئين',
        en: 'Financial Literacy Program for Beginners',
        nl: 'Programma Financiële Geletterdheid voor Beginners',
      },
    ],
  },
  {
    id: 'experiential',
    icon: 'Map',
    title: {
      ar: 'التعلّم التجريبي',
      en: 'Experiential Learning',
      nl: 'Ervaringsgericht Leren',
    },
    shortDescription: {
      ar: 'تعلّم عبر التجربة المباشرة والأنشطة التطبيقية وربط المعرفة بواقع الميدان.',
      en: 'Learning through direct experience and practical activities, connecting knowledge with real-world situations.',
      nl: 'Leren door directe ervaring en praktische activiteiten, waarbij kennis wordt verbonden met situaties uit de praktijk.',
    },
    bullets: [
      {
        ar: 'جلسات ميدانية ومجتمعية',
        en: 'Field-based and community sessions',
        nl: 'Praktijkgerichte en maatschappelijke sessies',
      },
      {
        ar: 'ربط النظرية بتجارب حقيقية',
        en: 'Connecting theory with real-life experiences',
        nl: 'Theorie verbinden met ervaringen uit de praktijk',
      },
      {
        ar: 'فرق عمل وتقارير عرض قصيرة',
        en: 'Teamwork and short presentation reports',
        nl: 'Samenwerking in teams en korte presentatierapporten',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'يوم ميداني تعرّف على المؤسسات',
        en: 'Field Day: Discover Organizations',
        nl: 'Praktijkdag: Maak Kennis met Organisaties',
      },
      {
        ar: 'ورشة التعلم بالمشاريع',
        en: 'Project-Based Learning Workshop',
        nl: 'Workshop Projectmatig Leren',
      },
    ],
  },
  {
    id: 'future-minds',
    icon: 'Baby',
    title: {
      ar: 'الأطفال (عقول المستقبل)',
      en: 'Children (Future Minds)',
      nl: 'Kinderen (Toekomstige Geesten)',
    },
    shortDescription: {
      ar: 'أنشطة مناسبة للأعمار لتنمية الفضول والتعلم الآمن والممتع.',
      en: 'Age-appropriate activities that encourage curiosity and safe, enjoyable learning.',
      nl: 'Leeftijdsgeschikte activiteiten die nieuwsgierigheid en veilig, plezierig leren stimuleren.',
    },
    bullets: [
      {
        ar: 'مهارات التواصل والتعاون للناشئة',
        en: 'Communication and collaboration skills for young learners',
        nl: 'Communicatie- en samenwerkingsvaardigheden voor jonge deelnemers',
      },
      {
        ar: 'أساسيات التفكير الإبداعي',
        en: 'Fundamentals of creative thinking',
        nl: 'De basis van creatief denken',
      },
      {
        ar: 'برامج أسرية داعمة',
        en: 'Supportive family programs',
        nl: 'Ondersteunende gezinsprogramma’s',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'برنامج عقول المستقبل',
        en: 'Future Minds Program',
        nl: 'Programma Toekomstige Geesten',
      },
      {
        ar: 'ورشة القراءة والاستكشاف',
        en: 'Reading and Discovery Workshop',
        nl: 'Workshop Lezen en Ontdekken',
      },
    ],
  },
  {
    id: 'partnerships',
    icon: 'Handshake',
    title: {
      ar: 'الشراكات',
      en: 'Partnerships',
      nl: 'Partnerschappen',
    },
    shortDescription: {
      ar: 'بناء جسور مع مؤسسات وخبراء لخدمة المجتمع التعليمي بشكل أوسع.',
      en: 'Building bridges with institutions and experts to serve the educational community more broadly.',
      nl: 'Bruggen bouwen met instellingen en experts om de onderwijsgemeenschap breder te ondersteunen.',
    },
    bullets: [
      {
        ar: 'نماذج شراكة مرنة ومحددة الأهداف',
        en: 'Flexible, goal-oriented partnership models',
        nl: 'Flexibele samenwerkingsmodellen met duidelijke doelstellingen',
      },
      {
        ar: 'تكامل بين البرامج والخبرات',
        en: 'Integration of programs and expertise',
        nl: 'Samenhang tussen programma’s en expertise',
      },
      {
        ar: 'حوكمة واضحة للتعاون',
        en: 'Clear governance for collaboration',
        nl: 'Duidelijke afspraken en governance voor samenwerking',
      },
    ],
    suggestedPrograms: [
      {
        ar: 'باقة الشراكات المؤسسية',
        en: 'Institutional Partnerships Package',
        nl: 'Pakket voor Institutionele Partnerschappen',
      },
      {
        ar: 'ورشة تصميم برنامج مشترك',
        en: 'Joint Program Design Workshop',
        nl: 'Workshop voor het Ontwerpen van een Gezamenlijk Programma',
      },
    ],
  },
]


export type PublicDepartment = {
  id: string
  icon: string
  title: LocalizedString
  description: LocalizedString
  responsibilities: LocalizedString[]
}


export const departments10: PublicDepartment[] = [
  {
    id: 'exec',
    icon: 'Building2',
    title: {
      ar: 'الإدارة العليا',
      en: 'Executive Management',
      nl: 'Directie',
    },
    description: {
      ar: 'الرؤية الاستراتيجية، التوجه العام، والالتزام بأثر المنصة طويل المدى.',
      en: 'Strategic vision, overall direction, and commitment to the platform’s long-term impact.',
      nl: 'Strategische visie, algemene koers en betrokkenheid bij de langetermijnimpact van het platform.',
    },
    responsibilities: [
      {
        ar: 'اعتماد السياسات والأولويات السنوية',
        en: 'Approving policies and annual priorities',
        nl: 'Het goedkeuren van beleid en jaarlijkse prioriteiten',
      },
      {
        ar: 'تمثيل EMC أمام الشركاء',
        en: 'Representing EMC to partners',
        nl: 'EMC vertegenwoordigen tegenover partners',
      },
      {
        ar: 'ضمان توافق البرامج مع الرسالة',
        en: 'Ensuring that programs align with the mission',
        nl: 'Ervoor zorgen dat programma’s aansluiten bij de missie',
      },
    ],
  },
  {
    id: 'programs',
    icon: 'Waypoints',
    title: {
      ar: 'البرامج والمسارات',
      en: 'Programs and Learning Pathways',
      nl: 'Programma’s en Leertrajecten',
    },
    description: {
      ar: 'تصميم وتنفيذ البرامج والمسارات التعليمية بجودة وتسلسل منطقي.',
      en: 'Designing and delivering educational programs and pathways with quality and a logical structure.',
      nl: 'Het ontwerpen en uitvoeren van educatieve programma’s en leertrajecten met kwaliteit en een logische opbouw.',
    },
    responsibilities: [
      {
        ar: 'هندسة المحتوى والجداول',
        en: 'Structuring content and schedules',
        nl: 'Het structureren van inhoud en planningen',
      },
      {
        ar: 'تنسيق المدربين والجلسات',
        en: 'Coordinating trainers and sessions',
        nl: 'Het coördineren van trainers en sessies',
      },
      {
        ar: 'قياس مخرجات التعلم',
        en: 'Measuring learning outcomes',
        nl: 'Het meten van leerresultaten',
      },
    ],
  },
  {
    id: 'operations',
    icon: 'Cog',
    title: {
      ar: 'العمليات والتشغيل',
      en: 'Operations',
      nl: 'Operationeel Beheer',
    },
    description: {
      ar: 'تشغيل يومي سلسل للفعاليات، التسجيل، والخدمات اللوجستية.',
      en: 'Ensuring smooth day-to-day operations for events, registration, and logistics.',
      nl: 'Zorgen voor een soepel dagelijks verloop van evenementen, registraties en logistieke diensten.',
    },
    responsibilities: [
      {
        ar: 'إدارة الجداول والقاعات والمنصات',
        en: 'Managing schedules, venues, and platforms',
        nl: 'Het beheren van planningen, locaties en platforms',
      },
      {
        ar: 'دعم تجربة المشارك من البداية للنهاية',
        en: 'Supporting the participant experience from beginning to end',
        nl: 'Deelnemers ondersteunen gedurende het volledige traject',
      },
      {
        ar: 'توثيق الإجراءات التشغيلية',
        en: 'Documenting operational procedures',
        nl: 'Het documenteren van operationele procedures',
      },
    ],
  },
  {
    id: 'marketing',
    icon: 'Megaphone',
    title: {
      ar: 'الإعلام والتسويق',
      en: 'Media and Marketing',
      nl: 'Media en Marketing',
    },
    description: {
      ar: 'إيصال الرسالة بوضوح وبناء هوية محتوى احترافية.',
      en: 'Communicating the mission clearly and building a professional content identity.',
      nl: 'De boodschap helder overbrengen en een professionele contentidentiteit opbouwen.',
    },
    responsibilities: [
      {
        ar: 'الحملات والقنوات الرقمية',
        en: 'Campaigns and digital channels',
        nl: 'Campagnes en digitale kanalen',
      },
      {
        ar: 'إنتاج مواد توعوية وتعليمية',
        en: 'Producing awareness and educational materials',
        nl: 'Het produceren van bewustmakings- en educatief materiaal',
      },
      {
        ar: 'تحليل التفاعل وتحسين العروض',
        en: 'Analyzing engagement and improving offerings',
        nl: 'Betrokkenheid analyseren en het aanbod verbeteren',
      },
    ],
  },
  {
    id: 'partnerships-pr',
    icon: 'UsersRound',
    title: {
      ar: 'الشراكات والعلاقات',
      en: 'Partnerships and Relations',
      nl: 'Partnerschappen en Relaties',
    },
    description: {
      ar: 'بناء علاقات مستدامة مع مؤسسات وخبراء ومجتمع مهني.',
      en: 'Building sustainable relationships with institutions, experts, and professional communities.',
      nl: 'Duurzame relaties opbouwen met instellingen, experts en professionele gemeenschappen.',
    },
    responsibilities: [
      {
        ar: 'تطوير اتفاقيات التعاون',
        en: 'Developing cooperation agreements',
        nl: 'Samenwerkingsovereenkomsten ontwikkelen',
      },
      {
        ar: 'تنسيق الفعاليات المشتركة',
        en: 'Coordinating joint events',
        nl: 'Gezamenlijke evenementen coördineren',
      },
      {
        ar: 'التواصل مع وسائل الإعلام والمجتمع',
        en: 'Communicating with media and the community',
        nl: 'Contact onderhouden met de media en de gemeenschap',
      },
    ],
  },
  {
    id: 'finance',
    icon: 'Landmark',
    title: {
      ar: 'المالية',
      en: 'Finance',
      nl: 'Financiën',
    },
    description: {
      ar: 'شفافية مالية، تخطيط موارد، وضبط التكاليف بمسؤولية.',
      en: 'Ensuring financial transparency, resource planning, and responsible cost control.',
      nl: 'Zorgen voor financiële transparantie, middelenplanning en verantwoord kostenbeheer.',
    },
    responsibilities: [
      {
        ar: 'الميزانيات والتقارير الدورية',
        en: 'Budgets and periodic reports',
        nl: 'Begrotingen en periodieke rapportages',
      },
      {
        ar: 'سياسات التسعير والمنح عند التوفر',
        en: 'Pricing and grant policies, where available',
        nl: 'Prijs- en subsidiebeleid, indien beschikbaar',
      },
      {
        ar: 'الامتثال للأنظمة المحلية',
        en: 'Compliance with local regulations',
        nl: 'Naleving van lokale regelgeving',
      },
    ],
  },
  {
    id: 'tech',
    icon: 'Cpu',
    title: {
      ar: 'التقنية',
      en: 'Technology',
      nl: 'Technologie',
    },
    description: {
      ar: 'بنية تقنية آمنة وتجربة رقمية موثوقة للمتعلمين والفريق.',
      en: 'Providing secure technical infrastructure and a reliable digital experience for learners and the team.',
      nl: 'Zorgen voor een veilige technische infrastructuur en een betrouwbare digitale ervaring voor deelnemers en het team.',
    },
    responsibilities: [
      {
        ar: 'صيانة المنصات والأنظمة',
        en: 'Maintaining platforms and systems',
        nl: 'Platforms en systemen onderhouden',
      },
      {
        ar: 'دعم المستخدمين التقني',
        en: 'Providing technical support to users',
        nl: 'Technische ondersteuning bieden aan gebruikers',
      },
      {
        ar: 'حماية البيانات والنسخ الاحتياطي',
        en: 'Data protection and backups',
        nl: 'Gegevensbescherming en back-ups',
      },
    ],
  },
  {
    id: 'hr',
    icon: 'UserCog',
    title: {
      ar: 'الموارد البشرية',
      en: 'Human Resources',
      nl: 'Personeelszaken',
    },
    description: {
      ar: 'استقطاب وتطوير ثقافة عمل احترافية وداعمة.',
      en: 'Attracting talent and developing a professional and supportive work culture.',
      nl: 'Talent aantrekken en een professionele en ondersteunende werkcultuur ontwikkelen.',
    },
    responsibilities: [
      {
        ar: 'التطوع والتوظيف حسب السياسات',
        en: 'Volunteer recruitment and hiring in accordance with policies',
        nl: 'Vrijwilligers werven en personeel aannemen volgens het beleid',
      },
      {
        ar: 'التدريب الداخلي للفريق',
        en: 'Internal team training',
        nl: 'Interne teamtraining',
      },
      {
        ar: 'تجارب موظف إيجابية',
        en: 'Creating positive employee experiences',
        nl: 'Positieve medewerkerservaringen creëren',
      },
    ],
  },
  {
    id: 'quality',
    icon: 'ShieldCheck',
    title: {
      ar: 'الجودة والحوكمة',
      en: 'Quality and Governance',
      nl: 'Kwaliteit en Governance',
    },
    description: {
      ar: 'ضمان جودة البرامج والخدمات، تطوير السياسات والإجراءات، متابعة مؤشرات الأداء والتحسين المستمر.',
      en: 'Ensuring the quality of programs and services, developing policies and procedures, monitoring performance indicators, and driving continuous improvement.',
      nl: 'De kwaliteit van programma’s en diensten waarborgen, beleid en procedures ontwikkelen, prestatie-indicatoren volgen en voortdurend verbeteren.',
    },
    responsibilities: [
      {
        ar: 'إدارة الجودة والاعتماد والمؤشرات',
        en: 'Managing quality, accreditation, and performance indicators',
        nl: 'Kwaliteit, accreditatie en prestatie-indicatoren beheren',
      },
      {
        ar: 'تحسين العمليات بناءً على الملاحظات',
        en: 'Improving processes based on feedback',
        nl: 'Processen verbeteren op basis van feedback',
      },
      {
        ar: 'التوثيق والامتثال',
        en: 'Documentation and compliance',
        nl: 'Documentatie en naleving',
      },
    ],
  },
  {
    id: 'community-wellbeing',
    icon: 'HeartHandshake',
    title: {
      ar: 'الصحة النفسية والوعي',
      en: 'Mental Health and Awareness',
      nl: 'Mentale Gezondheid en Bewustwording',
    },
    description: {
      ar: 'تنفيذ المبادرات المجتمعية والصحية، بناء الشراكات المجتمعية، دعم البرامج ذات الأثر الإنساني والتوعوي.',
      en: 'Implementing community and health initiatives, building community partnerships, and supporting programs with humanitarian and awareness impact.',
      nl: 'Maatschappelijke en gezondheidsinitiatieven uitvoeren, gemeenschapspartnerschappen opbouwen en programma’s ondersteunen met een humanitaire en bewustmakende impact.',
    },
    responsibilities: [
      {
        ar: 'المبادرات المجتمعية والصحية',
        en: 'Community and health initiatives',
        nl: 'Maatschappelijke en gezondheidsinitiatieven',
      },
      {
        ar: 'شراكات مع جهات الصحة والوعي',
        en: 'Partnerships with health and awareness organizations',
        nl: 'Samenwerkingen met gezondheids- en bewustmakingsorganisaties',
      },
      {
        ar: 'حماية المشاركين نفسياً واجتماعياً',
        en: 'Protecting participants’ psychological and social well-being',
        nl: 'Het psychologisch en sociaal welzijn van deelnemers beschermen',
      },
    ],
  },
  {
    id: 'strategy-planning',
    icon: 'Compass',
    title: {
      ar: 'إدارة الاستراتيجية والتخطيط المؤسسي',
      en: 'Strategy and Organizational Planning',
      nl: 'Strategie en Organisatieplanning',
    },
    description: {
      ar: 'الرؤية بعيدة المدى، الخطط المؤسسية، وقياس التقدم نحو الأهداف.',
      en: 'Long-term vision, organizational plans, and measuring progress toward goals.',
      nl: 'Langetermijnvisie, organisatieplannen en het meten van de voortgang richting doelstellingen.',
    },
    responsibilities: [
      {
        ar: 'التخطيط الاستراتيجي والمؤسسي',
        en: 'Strategic and organizational planning',
        nl: 'Strategische en organisatorische planning',
      },
      {
        ar: 'متابعة أهداف ومؤشرات الأداء',
        en: 'Monitoring objectives and performance indicators',
        nl: 'Doelstellingen en prestatie-indicatoren bewaken',
      },
      {
        ar: 'تطوير خطط النمذجة والنمو',
        en: 'Developing organizational models and growth plans',
        nl: 'Organisatiemodellen en groeiplannen ontwikkelen',
      },
    ],
  },
  {
    id: 'ai-transformation',
    icon: 'Bot',
    title: {
      ar: 'إدارة الذكاء الاصطناعي والتحول الرقمي',
      en: 'Artificial Intelligence and Digital Transformation',
      nl: 'Kunstmatige Intelligentie en Digitale Transformatie',
    },
    description: {
      ar: 'توظيف الذكاء الاصطناعي وأتمتة العمليات وقيادة التحول الرقمي.',
      en: 'Applying artificial intelligence, automating processes, and leading digital transformation.',
      nl: 'Kunstmatige intelligentie toepassen, processen automatiseren en digitale transformatie leiden.',
    },
    responsibilities: [
      {
        ar: 'حلول وتطبيقات الذكاء الاصطناعي',
        en: 'Artificial intelligence solutions and applications',
        nl: 'Oplossingen en toepassingen voor kunstmatige intelligentie',
      },
      {
        ar: 'أتمتة وتطوير سير العمليات',
        en: 'Automating and improving workflows',
        nl: 'Werkprocessen automatiseren en verbeteren',
      },
      {
        ar: 'بناء الوعي والابتكار الرقمي',
        en: 'Building digital awareness and innovation',
        nl: 'Digitaal bewustzijn en innovatie stimuleren',
      },
    ],
  },
  {
    id: 'digital-ambassadors',
    icon: 'Globe',
    title: {
      ar: 'إدارة سفراء التحول الرقمي',
      en: 'Digital Transformation Ambassadors',
      nl: 'Ambassadeurs voor Digitale Transformatie',
    },
    description: {
      ar: 'قيادة شبكة سفراء التحول الرقمي ونشر المعرفة الرقمية بالجامعات والمؤسسات.',
      en: 'Leading the digital transformation ambassadors network and promoting digital knowledge across universities and institutions.',
      nl: 'Het netwerk van ambassadeurs voor digitale transformatie leiden en digitale kennis verspreiden binnen universiteiten en instellingen.',
    },
    responsibilities: [
      {
        ar: 'إدارة وتنظيم برنامج السفراء',
        en: 'Managing and organizing the ambassadors program',
        nl: 'Het ambassadeursprogramma beheren en organiseren',
      },
      {
        ar: 'تنسيق المبادرات الميدانية ورعاية الطلاب',
        en: 'Coordinating field initiatives and student support',
        nl: 'Praktijkinitiatieven en studentenbegeleiding coördineren',
      },
      {
        ar: 'تمثيل EMC في المحافل والجامعات',
        en: 'Representing EMC at events and universities',
        nl: 'EMC vertegenwoordigen bij evenementen en universiteiten',
      },
    ],
  },
  {
    id: 'advisors',
    icon: 'UserCheck',
    title: {
      ar: 'إدارة الاستشارات والمستشارين',
      en: 'Consulting and Advisors Management',
      nl: 'Advies en Adviseursbeheer',
    },
    description: {
      ar: 'تقديم الاستشارات التخصصية وتنظيم الاجتماعات الدورية مع الإدارات.',
      en: 'Providing specialized consultations and organizing regular meetings with departments.',
      nl: 'Gespecialiseerd advies bieden en periodieke vergaderingen met afdelingen organiseren.',
    },
    responsibilities: [
      {
        ar: 'تنسيق الجلسات الاستشارية',
        en: 'Coordinating advisory sessions',
        nl: 'Adviesgesprekken coördineren',
      },
      {
        ar: 'تقديم الرأي والحلول التخصصية',
        en: 'Providing expert opinions and specialized solutions',
        nl: 'Deskundig advies en gespecialiseerde oplossingen bieden',
      },
      {
        ar: 'دعم الإدارات بالخبرات النوعية',
        en: 'Supporting departments with specialized expertise',
        nl: 'Afdelingen ondersteunen met gespecialiseerde expertise',
      },
    ],
  },
]


export type PartnershipType = {
  title: LocalizedString
  description: LocalizedString
  icon: string
}


export const partnershipTypes: PartnershipType[] = [
  {
    icon: 'School',
    title: {
      ar: 'الجامعات والمؤسسات التعليمية',
      en: 'Universities and Educational Institutions',
      nl: 'Universiteiten en Onderwijsinstellingen',
    },
    description: {
      ar: 'تعاون أكاديمي في برامج، ورش، ومسارات للطلاب والخريجين.',
      en: 'Academic collaboration through programs, workshops, and pathways for students and graduates.',
      nl: 'Academische samenwerking via programma’s, workshops en trajecten voor studenten en afgestudeerden.',
    },
  },
  {
    icon: 'BookMarked',
    title: {
      ar: 'المدارس والمعاهد',
      en: 'Schools and Institutes',
      nl: 'Scholen en Instituten',
    },
    description: {
      ar: 'أنشطة موجهة للناشئة والمعلمين بما يتوافق مع أهداف المؤسسة.',
      en: 'Activities for young learners and teachers that align with the institution’s objectives.',
      nl: 'Activiteiten voor jongeren en docenten die aansluiten bij de doelstellingen van de instelling.',
    },
  },
  {
    icon: 'Factory',
    title: {
      ar: 'الشركات ومراكز التدريب',
      en: 'Companies and Training Centers',
      nl: 'Bedrijven en Opleidingscentra',
    },
    description: {
      ar: 'تدريب مهارات، ورش داخلية، وبرامج تطوير الموظفين.',
      en: 'Skills training, in-house workshops, and employee development programs.',
      nl: 'Vaardigheidstrainingen, interne workshops en programma’s voor personeelsontwikkeling.',
    },
  },
  {
    icon: 'Mic2',
    title: {
      ar: 'المدربون والخبراء',
      en: 'Trainers and Experts',
      nl: 'Trainers en Experts',
    },
    description: {
      ar: 'انضمام كمدرب معتمد أو شريك محتوى ضمن معايير الجودة.',
      en: 'Join as an accredited trainer or content partner in accordance with quality standards.',
      nl: 'Aansluiten als erkende trainer of contentpartner volgens de kwaliteitsnormen.',
    },
  },
  {
    icon: 'HeartHandshake',
    title: {
      ar: 'المبادرات المجتمعية',
      en: 'Community Initiatives',
      nl: 'Maatschappelijke Initiatieven',
    },
    description: {
      ar: 'مشاريع أثرية تدعم الفئات الأكثر احتياجاً للتعلم والتمكين.',
      en: 'Impact-driven projects that support groups with the greatest need for learning and empowerment.',
      nl: 'Impactgerichte projecten die groepen ondersteunen met de grootste behoefte aan leren en empowerment.',
    },
  },
  {
    icon: 'BadgeDollarSign',
    title: {
      ar: 'الجهات الداعمة والرعاة',
      en: 'Supporting Organizations and Sponsors',
      nl: 'Ondersteunende Organisaties en Sponsors',
    },
    description: {
      ar: 'شراكات رعاية مسؤولة تخدم المجتمع التعليمي دون المساس بالاستقلالية الأكاديمية.',
      en: 'Responsible sponsorship partnerships that serve the educational community without compromising academic independence.',
      nl: 'Verantwoorde sponsorpartnerschappen die de onderwijsgemeenschap ondersteunen zonder de academische onafhankelijkheid aan te tasten.',
    },
  },
]


/** Contact / footer — aligned branding */
export const siteContact = {
  /**
   * Number supplied by the team drop of 2026-08 (replaces the placeholder).
   * Footer phone row stays hidden pending the founder's confirmation text
   * (STATE gate) — restoring it is a one-line change.
   */
  phone: '+31 6 86443340',
  telLink: 'tel:+31686443340',
  email: 'info@edumc.nl',
  supportEmail: 'support@edumc.nl',
  
location: {
  ar: 'أمستردام، هولندا خدمة أونلاين ومجتمعات عربية وهولندية',
  en: 'Amsterdam, Netherlands. Online services and Arab and Dutch communities.',
  nl: 'Amsterdam, Nederland. Online diensten en Arabische en Nederlandse gemeenschappen.',
},
hours: {
  ar: 'الأحد الخميس، 9:00 18:00 (بتوقيت أوروبا الوسطى)',
  en: 'Sunday–Thursday, 9:00 AM–6:00 PM (Central European Time)',
  nl: 'Zondag–donderdag, 09:00–18:00 uur (Midden-Europese tijd)',
},

  social: {
    website: 'https://edumc.nl/',
    linkedin: 'https://www.linkedin.com/company/edumastarcentral/',
    instagram: 'https://www.instagram.com/edumastarcentral?igsh=cXhrM3R5amZhOG55',
    youtube: 'https://www.youtube.com/@edumc',
    x: 'https://x.com/edumastarcenter?s=11',
    facebook: 'https://www.facebook.com/share/17itBQmpBt/?mibextid=wwXIfr',
    tiktok: 'https://www.tiktok.com/@edumastarcentral?_r=1&_t=ZG-97ZAYywXre4',
    telegram: 'https://t.me/edumastarcentral',
    whatsapp: 'https://whatsapp.com/channel/0029VbAtDXCL2AU0PWYSSW40',
    whatsappPhone: 'https://wa.me/31624690630',
  },
}
