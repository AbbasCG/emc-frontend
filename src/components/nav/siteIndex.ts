/**
 * Site index data — every public destination, grouped into a small number of
 * MAIN sections whose children unfold on demand. Kept apart from the panel
 * component so Fast Refresh stays clean (react-refresh/only-export-components).
 */

export type IndexLink = {
  href: string
  label: string
  labelKey: string
  description: string
  descriptionKey: string
}
export type IndexGroup = {
  /** Main section name — this is what the visitor scans first. */
  title: string
  titleKey: string
  /** One line explaining what the whole section is for. */
  lead: string
  leadKey: string
  links: readonly IndexLink[]
}

export const SITE_INDEX: readonly IndexGroup[] = [
  {
    title: 'تعلّم',
    titleKey: 'nav.siteIndex.learn.title',
    lead: 'الدورات والمسارات والزمالة والورش كل ما تتعلّمه هنا',
    leadKey: 'nav.siteIndex.learn.lead',
    links: [
      { href: '/learn', label: 'رحلة التعلّم', labelKey: 'nav.siteIndex.learn.links.learn.label', description: 'خمس محطات واختبار يحدّد نقطة انطلاقك', descriptionKey: 'nav.siteIndex.learn.links.learn.description' },
      { href: '/ai-level', label: 'اختبر مستواك في AI', labelKey: 'nav.siteIndex.learn.links.aiLevel.label', description: '15 سؤالاً ونتيجة فورية وخطة شخصية', descriptionKey: 'nav.siteIndex.learn.links.aiLevel.description' },
      { href: '/courses', label: 'الدورات', labelKey: 'nav.siteIndex.learn.links.courses.label', description: 'مهارة محددة في أسابيع، بمشروع تسلّمه', descriptionKey: 'nav.siteIndex.learn.links.courses.description' },
      { href: '/learning-paths', label: 'المسارات', labelKey: 'nav.siteIndex.learn.links.learningPaths.label', description: 'تخصص مهني كامل بملف أعمال', descriptionKey: 'nav.siteIndex.learn.links.learningPaths.description' },
      { href: '/workshops', label: 'الورش المجانية', labelKey: 'nav.siteIndex.learn.links.workshops.label', description: 'بث مباشر شهري وشهادة حضور', descriptionKey: 'nav.siteIndex.learn.links.workshops.description' },
      { href: '/fellowship', label: 'الزمالة', labelKey: 'nav.siteIndex.learn.links.fellowship.label', description: 'عمل حقيقي بإشراف خبراء بالقبول فقط', descriptionKey: 'nav.siteIndex.learn.links.fellowship.description' },
      { href: '/tracks', label: 'المجالات', labelKey: 'nav.siteIndex.learn.links.tracks.label', description: 'اثنا عشر محوراً تغطي منظومة EMC', descriptionKey: 'nav.siteIndex.learn.links.tracks.description' },
    ],
  },
  {
    title: 'المركز',
    titleKey: 'nav.siteIndex.center.title',
    lead: 'من نحن، وكيف نعمل، وما أثرنا',
    leadKey: 'nav.siteIndex.center.lead',
    links: [
      { href: '/about', label: 'عن المركز', labelKey: 'nav.siteIndex.center.links.about.label', description: 'القصة والرؤية ومن نحن', descriptionKey: 'nav.siteIndex.center.links.about.description' },
      { href: '/impact', label: 'الأثر', labelKey: 'nav.siteIndex.center.links.impact.label', description: 'أرقام معتمدة وتوزيع جغرافي', descriptionKey: 'nav.siteIndex.center.links.impact.description' },
      { href: '/ar/team', label: 'فريق EMC', labelKey: 'nav.siteIndex.center.links.team.label', description: 'القيادة والفرق التنفيذية', descriptionKey: 'nav.siteIndex.center.links.team.description' },
      { href: '/instructors', label: 'المدرّبون', labelKey: 'nav.siteIndex.center.links.instructors.label', description: 'من يقف خلف كل برنامج', descriptionKey: 'nav.siteIndex.center.links.instructors.description' },
      { href: '/departments', label: 'الأقسام والإدارات', labelKey: 'nav.siteIndex.center.links.departments.label', description: 'كيف تُدار المنظومة', descriptionKey: 'nav.siteIndex.center.links.departments.description' },
      { href: '/platform', label: 'المنصة', labelKey: 'nav.siteIndex.center.links.platform.label', description: 'نظام التعلّم والأدوات الرقمية', descriptionKey: 'nav.siteIndex.center.links.platform.description' },
    ],
  },
  {
    title: 'انضم إلينا',
    titleKey: 'nav.siteIndex.join.title',
    lead: 'شارك بخبرتك أو بمؤسستك أو بوقتك',
    leadKey: 'nav.siteIndex.join.lead',
    links: [
      { href: '/join-trainer', label: 'انضم إلينا كمدرب', labelKey: 'nav.siteIndex.join.links.joinTrainer.label', description: 'تقديم دورات وبرامج تدريبية متخصصة في الذكاء الاصطناعي', descriptionKey: 'nav.siteIndex.join.links.joinTrainer.description' },
      { href: '/join-expert', label: 'انضم إلينا كخبير', labelKey: 'nav.siteIndex.join.links.joinExpert.label', description: 'الانضمام كخبير، محكّم، أو مرشد في فعاليات ومشاريع EMC', descriptionKey: 'nav.siteIndex.join.links.joinExpert.description' },
      { href: '/partnerships', label: 'الشراكات', labelKey: 'nav.siteIndex.join.links.partnerships.label', description: 'تعاون مؤسسي وأكاديمي', descriptionKey: 'nav.siteIndex.join.links.partnerships.description' },
      { href: '/business', label: 'للمؤسسات', labelKey: 'nav.siteIndex.join.links.business.label', description: 'تدريب مبني على حاجة فريقك', descriptionKey: 'nav.siteIndex.join.links.business.description' },
      { href: '/consultants', label: 'قدّم كمستشار', labelKey: 'nav.siteIndex.join.links.consultants.label', description: 'انضم إلى إدارة المستشارين بخبرتك', descriptionKey: 'nav.siteIndex.join.links.consultants.description' },
      { href: '/volunteer', label: 'التطوع', labelKey: 'nav.siteIndex.join.links.volunteer.label', description: 'شارك بوقتك وخبرتك', descriptionKey: 'nav.siteIndex.join.links.volunteer.description' },
      { href: '/volunteer-opportunities', label: 'فرص التطوع', labelKey: 'nav.siteIndex.join.links.volunteerOpportunities.label', description: 'تصفّح الفرص المفتوحة وقدّم عليها', descriptionKey: 'nav.siteIndex.join.links.volunteerOpportunities.description' },
      { href: '/ambassador', label: 'سفراء EMC', labelKey: 'nav.siteIndex.join.links.ambassador.label', description: 'مثّل المركز في بلدك', descriptionKey: 'nav.siteIndex.join.links.ambassador.description' },
      { href: '/submit-workshop', label: 'تقديم ورشة', labelKey: 'nav.siteIndex.join.links.submitWorkshop.label', description: 'قدّم ورشتك لجمهور EMC', descriptionKey: 'nav.siteIndex.join.links.submitWorkshop.description' },
    ],
  },
  {
    title: 'خدمات ودعم',
    titleKey: 'nav.siteIndex.support.title',
    lead: 'ما تحتاجه بعد التسجيل، وقبله',
    leadKey: 'nav.siteIndex.support.lead',
    links: [
      { href: '/verify', label: 'التحقق من الشهادات', labelKey: 'nav.siteIndex.support.links.verify.label', description: 'تأكيد صحة أي شهادة برقمها', descriptionKey: 'nav.siteIndex.support.links.verify.description' },
      { href: '/support', label: 'الدعم', labelKey: 'nav.siteIndex.support.links.support.label', description: 'مساعدة في التسجيل والدفع والوصول', descriptionKey: 'nav.siteIndex.support.links.support.description' },
      { href: '/knowledge', label: 'قاعدة المعرفة', labelKey: 'nav.siteIndex.support.links.knowledge.label', description: 'أدلة وإجابات جاهزة', descriptionKey: 'nav.siteIndex.support.links.knowledge.description' },
      { href: '/contact', label: 'تواصل معنا', labelKey: 'nav.siteIndex.support.links.contact.label', description: 'أسئلة، دعم، أو اقتراح', descriptionKey: 'nav.siteIndex.support.links.contact.description' },
    ],
  },
]
