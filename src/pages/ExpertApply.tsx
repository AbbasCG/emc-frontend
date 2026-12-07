import { useState, useRef, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useNavigate } from 'react-router'

import { useTranslation } from 'react-i18next'

import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  User,
  GraduationCap,
  Star,
  Check,
  AlertCircle,
  Info,
  Briefcase,
  Users,
  Settings,
  Calendar,
  HeartHandshake,
  ClipboardCheck,
  Mic,
  Lightbulb,
  Search,
  BookOpen
} from 'lucide-react'
import PageHeader from '@/components/PageHeader'
import PublicSeo from '@/components/public/PublicSeo'
import CountrySelector, { COUNTRIES } from '@/components/ui/CountrySelector'
import { submitExpertApplication, type ExpertApplicationPayload } from '@/api/expertApi'
import { getLaravelFieldErrors } from '@/api/apiErrors'
import toast from '@/lib/toast'

const defaultForm: ExpertApplicationPayload = {
  full_name: '',
  country: '',
  city: '',
  whatsapp_number: '',
  email: '',
  linkedin_url: '',

  primary_specialty: '',
  academic_qualification: '',
  current_employer: '',
  job_title: '',
  years_of_experience: '',

  expertise_fields: [],
  expertise_level: '',
  tools_technologies: '',

  contribution_roles: [],

  trainer_fields: [],
  trainer_program_types: [],
  trainer_target_audiences: [],
  trainer_delivery_mode: [],
  trainer_has_experience: false,
  trainer_years_experience: '',
  trainer_previous_courses: '',
  trainer_content_readiness: '',

  expert_specialty_areas: '',
  expert_contribution_types: [],
  expert_achievements: '',
  expert_has_certifications: false,
  expert_certifications_details: '',

  consultant_fields: [],
  consultant_types: [],
  consultant_previous_clients: '',
  consultant_target_clients: [],

  events_types: [],
  events_contribution_areas: [],
  events_previous_events: '',

  mentor_fields: [],
  mentor_target_audiences: [],
  mentor_session_types: [],

  evaluator_fields: [],
  evaluator_types: [],

  participant_project_types: [],
  participant_contribution_method: '',

  availability_times: [],
  availability_level: '',
  collaboration_preferences: [],

  bio: '',
  unique_value: '',
  agree_to_contact: false,
  agree_to_store_data: false,
}

/* ── Options Catalog ── */
const ACADEMIC_QUALIFICATION_OPTIONS = [
  'دبلوم',
  'بكالوريوس',
  'ماجستير',
  'دكتوراه',
  'شهادة مهنية / احترافية',
  'أخرى'
]

const YEARS_EXPERIENCE_OPTIONS = [
  'أقل من سنة',
  '1–3 سنوات',
  '3–5 سنوات',
  '5–10 سنوات',
  'أكثر من 10 سنوات'
]

const EXPERTISE_FIELDS = [
  'الذكاء الاصطناعي',
  'البيانات وتحليل الأعمال',
  'البرمجة والتطوير',
  'الأمن السيبراني',
  'التحول الرقمي',
  'التصميم وتجربة المستخدم',
  'التسويق والإعلام الرقمي',
  'الإنتاج الإعلامي',
  'المبيعات وخدمة العملاء',
  'التأهيل المهني',
  'ريادة الأعمال',
  'القيادة والإدارة',
  'الأطفال والناشئون',
  'اللغات والمهارات الشخصية',
  'أخرى'
]

const EXPERTISE_LEVEL_OPTIONS = ['مبتدئ', 'متوسط', 'متقدم', 'خبير', 'متخصص مهني']

const CONTRIBUTION_ROLES = [
  'مدرب / مدربة',
  'خبير / خبيرة',
  'مستشار / مستشارة',
  'متخصص / متخصصة في الفعاليات والمؤتمرات',
  'مرشد / Mentor',
  'محكم / مقيّم للمشاريع والتحديات',
  'مشارك في المبادرات والمشاريع',
  'أخرى'
]

/* ── Specific Role Options ── */
const TRAINER_PROGRAM_TYPES = [
  'ورش عمل قصيرة',
  'دورات تدريبية',
  'برامج احترافية',
  'مسارات تدريبية',
  'دبلومات',
  'معسكرات تدريبية',
  'محاضرات وندوات',
  'برامج تأهيل مهني',
  'برامج تدريب للشركات والمؤسسات',
  'مشاريع تطبيقية'
]

const TRAINER_TARGET_AUDIENCES = [
  'طلاب المدارس',
  'طلاب الجامعات',
  'الخريجون',
  'الباحثون عن عمل',
  'الموظفون',
  'رواد الأعمال',
  'أصحاب المشاريع',
  'المبتدئون',
  'المتخصصون',
  'المحترفون',
  'أخرى'
]

const TRAINER_DELIVERY_MODES = ['عن بُعد', 'حضوري', 'كلاهما']

const TRAINER_CONTENT_READINESS_OPTIONS = [
  'نعم، لدي منهج تدريبي متكامل',
  'لدي محتوى تدريبي جزئي',
  'لدي خبرة ويمكنني إعداد المحتوى',
  'لا، وأرغب في تطوير المحتوى بالتعاون مع EMC'
]

const EXPERT_CONTRIBUTION_TYPES = [
  'مراجعة وتقييم البرامج',
  'تطوير البرامج والمسارات',
  'مراجعة المحتوى العلمي',
  'تقديم الخبرة المهنية',
  'الدراسات والبحوث',
  'تقييم المشاريع',
  'المشاركة في اللجان المتخصصة',
  'تقديم الرأي والاستشارات الفنية',
  'تطوير المبادرات',
  'أخرى'
]

const CONSULTANT_FIELDS = [
  'الذكاء الاصطناعي',
  'التحول الرقمي',
  'الاستراتيجية',
  'الأعمال',
  'التسويق',
  'البيانات',
  'التقنية',
  'الموارد البشرية',
  'ريادة الأعمال',
  'إدارة المشاريع',
  'التعليم والتدريب',
  'أخرى'
]

const CONSULTANT_TYPES = [
  'استشارات استراتيجية',
  'استشارات تقنية',
  'استشارات التحول الرقمي',
  'استشارات الذكاء الاصطناعي',
  'استشارات الأعمال',
  'استشارات التسويق',
  'استشارات المشاريع',
  'استشارات التدريب والتطوير',
  'تقييم وتطوير المشاريع',
  'أخرى'
]

const CONSULTANT_TARGET_CLIENTS = [
  'أفراد',
  'شركات',
  'مؤسسات',
  'جامعات',
  'مدارس',
  'جهات حكومية',
  'منظمات ومؤسسات غير ربحية',
  'رواد أعمال',
  'شركات ناشئة'
]

const EVENTS_TYPES = [
  'مؤتمرات',
  'ملتقيات',
  'منتديات',
  'ورش عمل',
  'معسكرات تدريبية',
  'مسابقات وتحديات',
  'هاكاثونات',
  'ندوات',
  'فعاليات مجتمعية',
  'فعاليات رقمية',
  'فعاليات حضورية',
  'أخرى'
]

const EVENTS_CONTRIBUTION_AREAS = [
  'تصميم فكرة الفعالية',
  'بناء أجندة الفعالية',
  'تصميم تجربة المشاركين',
  'إدارة وتنظيم الفعالية',
  'تنسيق المتحدثين والخبراء',
  'إدارة الجلسات',
  'إدارة العمليات',
  'إدارة الفعاليات الرقمية',
  'تصميم المسابقات والتحديات',
  'تطوير المبادرات',
  'إدارة فرق الفعاليات',
  'أخرى'
]

const MENTOR_FIELDS = [
  'التطوير المهني',
  'المسار الوظيفي',
  'ريادة الأعمال',
  'الذكاء الاصطناعي',
  'البيانات',
  'التقنية',
  'التسويق',
  'بناء المشاريع',
  'العمل الحر',
  'القيادة',
  'أخرى'
]

const MENTOR_TARGET_AUDIENCES = [
  'الطلاب',
  'الخريجون',
  'الباحثون عن عمل',
  'رواد الأعمال',
  'أصحاب المشاريع',
  'المتخصصون',
  'أصحاب الأفكار والمشاريع الناشئة'
]

const MENTOR_SESSION_TYPES = [
  'جلسات فردية',
  'جلسات جماعية',
  'مراجعة المشاريع',
  'توجيه مهني',
  'توجيه ريادي',
  'مراجعة الخطط',
  'بناء المسار المهني',
  'أخرى'
]

const EVALUATOR_FIELDS = [
  'الذكاء الاصطناعي',
  'البيانات',
  'البرمجة',
  'ريادة الأعمال',
  'التسويق',
  'التحول الرقمي',
  'الابتكار',
  'التصميم',
  'المشاريع التقنية',
  'أخرى'
]

const EVALUATOR_TYPES = [
  'تقييم المشاريع',
  'تقييم الأفكار',
  'تقييم العروض التقديمية',
  'تقييم النماذج الأولية',
  'تقييم المسابقات والتحديات',
  'تقييم المشاريع النهائية',
  'تحكيم الهاكاثونات',
  'أخرى'
]

const PARTICIPANT_PROJECT_TYPES = [
  'مبادرات تعليمية',
  'مبادرات تقنية',
  'مبادرات الذكاء الاصطناعي',
  'مبادرات مجتمعية',
  'مشاريع بحثية',
  'مسابقات وتحديات',
  'هاكاثونات',
  'برامج شبابية',
  'مشاريع ريادة الأعمال',
  'مشاريع التحول الرقمي',
  'أخرى'
]

const AVAILABILITY_TIMES = ['صباحًا', 'ظهرًا', 'مساءً', 'نهاية الأسبوع', 'حسب الاتفاق']

const AVAILABILITY_LEVELS = [
  'متاح بشكل منتظم',
  'متاح حسب جدول البرامج',
  'متاح عند وجود فرص مناسبة',
  'متاح للمشاريع والبرامج القصيرة فقط'
]

const COLLABORATION_PREFERENCES = [
  'تعاون مستمر',
  'تعاون حسب البرامج',
  'مشاريع قصيرة',
  'مبادرات وفعاليات',
  'استشارات',
  'تدريب',
  'شراكات معرفية',
  'أخرى'
]

const OPTION_TRANSLATION_KEYS: Record<string, string> = {
  // نعم ولا والخيارات العامة
  'نعم': 'yes',
  'لا': 'no',
  'أخرى': 'other',
  'حضوري': 'inPerson',
  'عن بُعد': 'remote',
  'كلاهما': 'both',

  // المؤهل الأكاديمي
  'دبلوم': 'diploma',
  'بكالوريوس': 'bachelor',
  'ماجستير': 'master',
  'دكتوراه': 'doctorate',
  'شهادة مهنية / احترافية': 'professionalCertificate',

  // سنوات الخبرة
  'أقل من سنة': 'lessThanYear',
  '1–3 سنوات': 'oneToThreeYears',
  '3–5 سنوات': 'threeToFiveYears',
  '5–10 سنوات': 'fiveToTenYears',
  'أكثر من 10 سنوات': 'moreThanTenYears',

  // مجالات الخبرة العامة
  'الذكاء الاصطناعي': 'artificialIntelligence',
  'البيانات وتحليل الأعمال': 'dataAndBusinessAnalytics',
  'البرمجة والتطوير': 'programmingAndDevelopment',
  'الأمن السيبراني': 'cybersecurity',
  'التحول الرقمي': 'digitalTransformation',
  'التصميم وتجربة المستخدم': 'designAndUX',
  'التسويق والإعلام الرقمي': 'digitalMarketingAndMedia',
  'الإنتاج الإعلامي': 'mediaProduction',
  'المبيعات وخدمة العملاء': 'salesAndCustomerService',
  'التأهيل المهني': 'professionalQualification',
  'ريادة الأعمال': 'entrepreneurship',
  'القيادة والإدارة': 'leadershipAndManagement',
  'الأطفال والناشئون': 'childrenAndYouth',
  'اللغات والمهارات الشخصية': 'languagesAndSoftSkills',

  // مستوى الخبرة
  'مبتدئ': 'beginner',
  'متوسط': 'intermediate',
  'متقدم': 'advanced',
  'خبير': 'expert',
  'متخصص مهني': 'professionalSpecialist',

  // أدوار المساهمة
  'مدرب / مدربة': 'trainer',
  'خبير / خبيرة': 'specialistExpert',
  'مستشار / مستشارة': 'consultant',
  'متخصص / متخصصة في الفعاليات والمؤتمرات': 'eventsSpecialist',
  'مرشد / Mentor': 'mentor',
  'محكم / مقيّم للمشاريع والتحديات': 'evaluator',
  'مشارك في المبادرات والمشاريع': 'initiativeParticipant',

  // أنواع البرامج التدريبية
  'ورش عمل قصيرة': 'shortWorkshops',
  'دورات تدريبية': 'trainingCourses',
  'برامج احترافية': 'professionalPrograms',
  'مسارات تدريبية': 'trainingPaths',
  'دبلومات': 'diplomaPrograms',
  'معسكرات تدريبية': 'trainingCamps',
  'محاضرات وندوات': 'lecturesAndSeminars',
  'برامج تأهيل مهني': 'professionalQualificationPrograms',
  'برامج تدريب للشركات والمؤسسات': 'corporateTrainingPrograms',
  'مشاريع تطبيقية': 'practicalProjects',

  // الفئات المستهدفة للتدريب
  'طلاب المدارس': 'schoolStudents',
  'طلاب الجامعات': 'universityStudents',
  'الخريجون': 'graduates',
  'الباحثون عن عمل': 'jobSeekers',
  'الموظفون': 'employees',
  'رواد الأعمال': 'entrepreneurs',
  'أصحاب المشاريع': 'businessOwners',
  'المبتدئون': 'beginners',
  'المتخصصون': 'specialists',
  'المحترفون': 'professionals',

  // جاهزية المحتوى التدريبي
  'نعم، لدي منهج تدريبي متكامل': 'completeTrainingCurriculum',
  'لدي محتوى تدريبي جزئي': 'partialTrainingContent',
  'لدي خبرة ويمكنني إعداد المحتوى': 'canDevelopTrainingContent',
  'لا، وأرغب في تطوير المحتوى بالتعاون مع EMC': 'needContentDevelopment',

  // أنواع مساهمات الخبراء
  'مراجعة وتقييم البرامج': 'programReviewAndEvaluation',
  'تطوير البرامج والمسارات': 'programAndPathwayDevelopment',
  'مراجعة المحتوى العلمي': 'academicContentReview',
  'تقديم الخبرة المهنية': 'professionalExpertise',
  'الدراسات والبحوث': 'studiesAndResearch',
  'تقييم المشاريع': 'projectEvaluation',
  'المشاركة في اللجان المتخصصة': 'specializedCommittees',
  'تقديم الرأي والاستشارات الفنية': 'technicalAdviceAndConsulting',
  'تطوير المبادرات': 'initiativeDevelopment',

  // مجالات الاستشارات
  'الاستراتيجية': 'strategy',
  'الأعمال': 'business',
  'التسويق': 'marketing',
  'البيانات': 'data',
  'التقنية': 'technology',
  'الموارد البشرية': 'humanResources',
  'إدارة المشاريع': 'projectManagement',
  'التعليم والتدريب': 'educationAndTraining',

  // أنواع الاستشارات
  'استشارات استراتيجية': 'strategicConsulting',
  'استشارات تقنية': 'technicalConsulting',
  'استشارات التحول الرقمي': 'digitalTransformationConsulting',
  'استشارات الذكاء الاصطناعي': 'aiConsulting',
  'استشارات الأعمال': 'businessConsulting',
  'استشارات التسويق': 'marketingConsulting',
  'استشارات المشاريع': 'projectConsulting',
  'استشارات التدريب والتطوير': 'trainingAndDevelopmentConsulting',
  'تقييم وتطوير المشاريع': 'projectAssessmentAndDevelopment',

  // الجهات المستهدفة للاستشارات
  'أفراد': 'individuals',
  'شركات': 'companies',
  'مؤسسات': 'institutions',
  'جامعات': 'universities',
  'مدارس': 'schools',
  'جهات حكومية': 'governmentEntities',
  'منظمات ومؤسسات غير ربحية': 'nonprofitOrganizations',
'رواد أعمال': 'entrepreneurs',
  'شركات ناشئة': 'startups',

  // أنواع الفعاليات
  'مؤتمرات': 'conferences',
  'ملتقيات': 'forums',
  'منتديات': 'discussionForums',
  'ورش عمل': 'workshops',
  'مسابقات وتحديات': 'competitionsAndChallenges',
  'هاكاثونات': 'hackathons',
  'ندوات': 'seminars',
  'فعاليات مجتمعية': 'communityEvents',
  'فعاليات رقمية': 'onlineEvents',
  'فعاليات حضورية': 'inPersonEvents',

  // مجالات المساهمة في الفعاليات
  'تصميم فكرة الفعالية': 'eventConceptDesign',
  'بناء أجندة الفعالية': 'eventAgendaPlanning',
  'تصميم تجربة المشاركين': 'participantExperienceDesign',
  'إدارة وتنظيم الفعالية': 'eventManagementAndOrganization',
  'تنسيق المتحدثين والخبراء': 'speakerAndExpertCoordination',
  'إدارة الجلسات': 'sessionManagement',
  'إدارة العمليات': 'operationsManagement',
  'إدارة الفعاليات الرقمية': 'onlineEventManagement',
  'تصميم المسابقات والتحديات': 'competitionAndChallengeDesign',
  'إدارة فرق الفعاليات': 'eventTeamManagement',

  // مجالات الإرشاد
  'التطوير المهني': 'professionalDevelopment',
  'المسار الوظيفي': 'careerPath',
  'بناء المشاريع': 'projectBuilding',
  'العمل الحر': 'freelancing',
  'القيادة': 'leadership',

  // الفئات المستهدفة للإرشاد
  'الطلاب': 'students',
  'أصحاب الأفكار والمشاريع الناشئة': 'aspiringEntrepreneurs',

  // أنواع جلسات الإرشاد
  'جلسات فردية': 'individualSessions',
  'جلسات جماعية': 'groupSessions',
  'مراجعة المشاريع': 'projectReview',
  'توجيه مهني': 'careerMentoring',
  'توجيه ريادي': 'entrepreneurshipMentoring',
  'مراجعة الخطط': 'planReview',
  'بناء المسار المهني': 'careerPathDevelopment',

  // مجالات التقييم
  'البرمجة': 'programming',
  'الابتكار': 'innovation',
  'التصميم': 'design',
  'المشاريع التقنية': 'technologyProjects',

  // أنواع التقييم
  'تقييم الأفكار': 'ideaEvaluation',
  'تقييم العروض التقديمية': 'presentationEvaluation',
  'تقييم النماذج الأولية': 'prototypeEvaluation',
  'تقييم المسابقات والتحديات': 'competitionAndChallengeEvaluation',
  'تقييم المشاريع النهائية': 'finalProjectEvaluation',
  'تحكيم الهاكاثونات': 'hackathonJudging',

  // أنواع المبادرات والمشاريع
  'مبادرات تعليمية': 'educationalInitiatives',
  'مبادرات تقنية': 'technologyInitiatives',
  'مبادرات الذكاء الاصطناعي': 'aiInitiatives',
  'مبادرات مجتمعية': 'communityInitiatives',
  'مشاريع بحثية': 'researchProjects',
  'برامج شبابية': 'youthPrograms',
  'مشاريع ريادة الأعمال': 'entrepreneurshipProjects',
  'مشاريع التحول الرقمي': 'digitalTransformationProjects',

  // أوقات التفرغ
  'صباحًا': 'morning',
  'ظهرًا': 'afternoon',
  'مساءً': 'evening',
  'نهاية الأسبوع': 'weekend',
  'حسب الاتفاق': 'byAgreement',

  // مستوى التفرغ
  'متاح بشكل منتظم': 'regularAvailability',
  'متاح حسب جدول البرامج': 'programScheduleAvailability',
  'متاح عند وجود فرص مناسبة': 'opportunityBasedAvailability',
  'متاح للمشاريع والبرامج القصيرة فقط': 'shortTermAvailability',

  // تفضيلات التعاون
  'تعاون مستمر': 'ongoingCollaboration',
  'تعاون حسب البرامج': 'programBasedCollaboration',
  'مشاريع قصيرة': 'shortTermProjects',
  'مبادرات وفعاليات': 'initiativesAndEvents',
  'استشارات': 'consulting',
  'تدريب': 'training',
  'شراكات معرفية': 'knowledgePartnerships',
}

/* ── UI Components ── */
function OptionalBadge({ label }: { label: string }) {
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
      {label}
    </span>
  )
}


function Field({
  label,
  error,
  required,
  optional,
  hint,
  children,
  optionalLabel,
  isRTL = true,
}: any) {
  return (
    <div className={isRTL ? 'block text-right' : 'block text-left'}>
      <div className={`mb-1.5 flex items-center gap-1.5 ${isRTL ? 'flex-row-reverse justify-end' : 'flex-row justify-start'}`}>
        <span className="text-sm font-black text-deepBlue">
          {label}
          {required && (
            <span className={isRTL ? 'mr-1 text-red-500' : 'ml-1 text-red-500'} aria-hidden="true">
              *
            </span>
          )}
        </span>
        {optional && <OptionalBadge label={optionalLabel} />}
      </div>

      {hint && (
        <span className="mb-1.5 block text-xs text-slate-500">
          {hint}
        </span>
      )}

      {children}

      {error && (
        <p
          className={`mt-1.5 text-[12px] font-bold text-red-600 ${isRTL ? 'text-right' : 'text-left'}`}
          role="alert"
        >
          {error}
        </p>
      )}
    </div>
  )
}


function Input({ id, value, onChange, placeholder, type = 'text', hasError, required, dir }: any) {
  return (
    <input
      id={id}
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      required={required}
      dir={dir}
      aria-invalid={hasError ? 'true' : undefined}
      className={`h-14 w-full rounded-xl border bg-slate-50 px-4 font-semibold text-deepBlue outline-none transition placeholder:text-slate-400 focus:bg-white focus:ring-4 focus:ring-sky-100 text-start ${
  hasError ? 'border-red-400' : 'border-slate-200 focus:border-customBlue'
}`}
    />
  )
}


function Textarea({
  id,
  value,
  onChange,
  placeholder,
  rows = 4,
  hasError,
  dir = 'rtl',
}: any) {
  return (
    <textarea
      id={id}
      value={value}
      rows={rows}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      dir={dir}
      aria-invalid={hasError ? 'true' : undefined}
      className={`w-full rounded-xl border bg-slate-50 px-4 py-3 font-semibold text-deepBlue outline-none transition placeholder:text-slate-400 focus:bg-white focus:ring-4 focus:ring-sky-100 ${
        dir === 'ltr' ? 'text-left' : 'text-right'
      } ${
        hasError ? 'border-red-400' : 'border-slate-200 focus:border-customBlue'
      }`}
    />
  )
}




function TagPicker({ options, selected, onChange, hasError, getLabel }: any) {
  const toggle = (opt: string) =>
    onChange(selected.includes(opt) ? selected.filter((s: string) => s !== opt) : [...selected, opt])

  return (
    <div className={`rounded-xl border p-4 ${hasError ? 'border-red-400' : 'border-slate-200'} bg-slate-50`}>
      <div className="flex flex-wrap gap-2">
        {options.map((opt: string) => {
          const active = selected.includes(opt)
          return (
            <button
              key={opt}
              type="button"
              onClick={() => toggle(opt)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-customBlue text-white shadow-sm'
                  : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-customBlue/40'
              }`}
            >
              {active && <Check size={12} />}
              {getLabel ? getLabel(opt) : opt}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function RadioGroup({ options, selected, onChange, hasError, getLabel }: any) {
  return (
    <div className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${hasError ? 'rounded-xl border border-red-400 p-2' : ''}`}>
      {options.map((opt: string) => {
        const active = selected === opt
        return (
          <button
            key={opt}
            type="button"
            onClick={() => onChange(opt)}
className={`flex items-center justify-between rounded-xl border px-4 py-3 text-start text-xs font-bold transition ${              active
                ? 'border-customBlue bg-customBlue/5 text-customBlue ring-1 ring-customBlue'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-white'
            }`}
          >
            <span>{getLabel ? getLabel(opt) : opt}</span>
            <div className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${active ? 'border-customBlue bg-customBlue' : 'border-slate-300'}`}>
              {active && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
            </div>
          </button>
        )
      })}
    </div>
  )
}


function ErrorSummary({
  errors,
  title,
  isRTL,
}: {
  errors: Record<string, string | undefined>
  title: string
  isRTL: boolean
}) {
  const entries = Object.values(errors).filter(Boolean) as string[]

  if (entries.length === 0) return null

  return (
    <div
      role="alert"
      className={`mb-6 rounded-2xl border border-red-200 bg-red-50 p-5 ${
        isRTL ? 'text-right' : 'text-left'
      }`}
    >
      <div className={`mb-2 flex items-center gap-2 ${
        isRTL ? 'justify-start' : 'justify-start'
      }`}>
        <AlertCircle size={18} className="shrink-0 text-red-500" />
        <span className="text-sm font-black text-red-700">
          {title}
        </span>
      </div>

      <ul className="space-y-1">
        {entries.map((msg, i) => (
          <li
            key={i}
            className="flex items-center justify-start gap-2 text-xs font-semibold text-red-600"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-400" />
            {msg}
          </li>
        ))}
      </ul>
    </div>
  )
}


/* ── Main Form Component ── */
export default function ExpertApply() {
  const navigate = useNavigate()
 const { t, i18n } = useTranslation()

  const isRTL = i18n.dir(i18n.language) === 'rtl'
const textDir = isRTL ? 'rtl' : 'ltr'
 const getOptionLabel = (option: string) => {
  const key = OPTION_TRANSLATION_KEYS[option]

  if (!key) return option

  return t(`expertApply.options.${key}`, {
    defaultValue: option,
  })
}
const TranslatedField = (props: any) => (
  <Field
    {...props}
    optionalLabel={t('expertApply.ui.optional')}
    isRTL={isRTL}
  />
)
  const [currentStep, setCurrentStep] = useState(1)
  const [form, setForm] = useState<ExpertApplicationPayload>(defaultForm)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [submitting, setSubmitting] = useState(false)
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set())

  const topRef = useRef<HTMLDivElement>(null)
  const errorSummaryRef = useRef<HTMLDivElement>(null)

  // Calculate dynamic steps based on selected roles
  const STEPS = useMemo(() => {
    const baseSteps = [
  { id: 'basic_info', label: t('expertApply.steps.basicInfo'), icon: User },
  { id: 'professional', label: t('expertApply.steps.professional'), icon: Briefcase },
  { id: 'expertise', label: t('expertApply.steps.expertise'), icon: Star },
  { id: 'roles', label: t('expertApply.steps.roles'), icon: HeartHandshake },
]

    const roles = form.contribution_roles
   if (roles.includes('مدرب / مدربة')) {
  baseSteps.push({ id: 'trainer', label: t('expertApply.steps.trainer'), icon: BookOpen })
}
if (roles.includes('خبير / خبيرة')) {
  baseSteps.push({ id: 'expert', label: t('expertApply.steps.expert'), icon: Lightbulb })
}
if (roles.includes('مستشار / مستشارة')) {
  baseSteps.push({ id: 'consultant', label: t('expertApply.steps.consultant'), icon: Users })
}
if (roles.includes('متخصص / متخصصة في الفعاليات والمؤتمرات')) {
  baseSteps.push({ id: 'events', label: t('expertApply.steps.events'), icon: Mic })
}
if (roles.includes('مرشد / Mentor')) {
  baseSteps.push({ id: 'mentor', label: t('expertApply.steps.mentor'), icon: GraduationCap })
}
if (roles.includes('محكم / مقيّم للمشاريع والتحديات')) {
  baseSteps.push({ id: 'evaluator', label: t('expertApply.steps.evaluator'), icon: Search })
}
if (roles.includes('مشارك في المبادرات والمشاريع')) {
  baseSteps.push({ id: 'participant', label: t('expertApply.steps.participant'), icon: Settings })
}

baseSteps.push(
  { id: 'availability', label: t('expertApply.steps.availability'), icon: Calendar },
  { id: 'about', label: t('expertApply.steps.about'), icon: Info },
  { id: 'consent', label: t('expertApply.steps.consent'), icon: ClipboardCheck },
)
    return baseSteps.map((s, idx) => ({ ...s, stepIndex: idx + 1 }))
  }, [form.contribution_roles, t, i18n.language])

  const validateStep = (stepIndex: number, data: ExpertApplicationPayload) => {
    const err: Record<string, string | undefined> = {}
    const step = STEPS.find(s => s.stepIndex === stepIndex)
    if (!step) return err

    
if (step.id === 'basic_info') {
  if (!data.full_name.trim()) err.full_name = t('expertApply.validation.fullName')
  if (!data.country) err.country = t('expertApply.validation.country')
  if (!data.city.trim()) err.city = t('expertApply.validation.city')
  if (!data.whatsapp_number.trim()) err.whatsapp_number = t('expertApply.validation.whatsapp')
  if (!data.email.trim()) err.email = t('expertApply.validation.email')

} else if (step.id === 'professional') {
  if (!data.primary_specialty.trim()) err.primary_specialty = t('expertApply.validation.primarySpecialty')
  if (!data.academic_qualification) err.academic_qualification = t('expertApply.validation.academicQualification')
  if (!data.job_title.trim()) err.job_title = t('expertApply.validation.jobTitle')
  if (!data.years_of_experience) err.years_of_experience = t('expertApply.validation.yearsOfExperience')

} else if (step.id === 'expertise') {
  if (data.expertise_fields.length === 0) err.expertise_fields = t('expertApply.validation.expertiseFields')
  if (!data.expertise_level) err.expertise_level = t('expertApply.validation.expertiseLevel')
  if (!data.tools_technologies.trim()) err.tools_technologies = t('expertApply.validation.toolsTechnologies')

} else if (step.id === 'roles') {
  if (data.contribution_roles.length === 0) err.contribution_roles = t('expertApply.validation.contributionRoles')

} else if (step.id === 'availability') {
  if (data.availability_times.length === 0) err.availability_times = t('expertApply.validation.availabilityTimes')
  if (!data.availability_level) err.availability_level = t('expertApply.validation.availabilityLevel')
  if (data.collaboration_preferences.length === 0) err.collaboration_preferences = t('expertApply.validation.collaborationPreferences')

} else if (step.id === 'about') {
  if (!data.bio.trim()) err.bio = t('expertApply.validation.bio')
  if (!data.unique_value.trim()) err.unique_value = t('expertApply.validation.uniqueValue')

} else if (step.id === 'consent') {
  if (!data.agree_to_contact) err.agree_to_contact = t('expertApply.validation.agreeToContact')
  if (!data.agree_to_store_data) err.agree_to_store_data = t('expertApply.validation.agreeToStoreData')
}

    return err
  }

  const set = useCallback((key: keyof ExpertApplicationPayload, val: any) => {
    setForm(prev => ({ ...prev, [key]: val }))
    setErrors(prev => ({ ...prev, [key]: undefined }))
  }, [])

  const surfaceErrors = useCallback((errs: Record<string, string | undefined>) => {
    requestAnimationFrame(() => {
      errorSummaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      const firstKey = Object.keys(errs).find(k => errs[k])
      if (firstKey) document.getElementById(firstKey)?.focus()
    })
  }, [])

  const goNext = () => {
    const errs = validateStep(currentStep, form)
    if (Object.keys(errs).length > 0) {
      setErrors(errs)
      setCompletedSteps(prev => {
        const s = new Set(prev)
        s.delete(currentStep)
        return s
      })
      surfaceErrors(errs)
      return
    }
    setErrors({})
    setCompletedSteps(prev => new Set([...prev, currentStep]))
    setCurrentStep(s => Math.min(s + 1, STEPS.length))
    topRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const goPrev = () => {
    setErrors({})
    setCurrentStep(s => Math.max(s - 1, 1))
    topRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const handleSubmit = async () => {
    const errs = validateStep(STEPS.length, form)
    if (Object.keys(errs).length > 0) {
      setErrors(errs)
      surfaceErrors(errs)
      return
    }
    if (submitting) return
    setSubmitting(true)
    try {
      const result = await submitExpertApplication(form)
     toast.success(t('expertApply.ui.success'))
      navigate('/join-expert/success', { state: result, replace: true })
    } catch (err: unknown) {
      const fieldErrors = getLaravelFieldErrors(err)
      if (fieldErrors && Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors)
        surfaceErrors(fieldErrors)
        toast.error(t('expertApply.ui.reviewFields'))
        return
      }
     toast.error(t('expertApply.ui.submitError'))
    } finally {
      setSubmitting(false)
    }
  }

  const progress = (completedSteps.size / STEPS.length) * 100
  const currentStepData = STEPS.find(s => s.stepIndex === currentStep)

  return (
   <main
  dir={isRTL ? 'rtl' : 'ltr'}
  lang={i18n.language}
  className={`bg-[#f4f7fb] pt-20 ${isRTL ? 'text-right' : 'text-left'}`}
  ref={topRef}
>
      <PublicSeo
  title={t('expertApply.pageTitle')}
  description={t('expertApply.pageDescription')}
  path="/join-expert"
/>

<PageHeader
  title={t('expertApply.title')}
  breadcrumbs={[
    { label: t('expertApply.home'), href: '/' },
    { label: t('expertApply.breadcrumb') },
  ]}
/>

      <section className="px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl">
          {/* Main Welcome & Introductory Text */}
          {currentStep === 1 && (
<div className={`mb-8 rounded-3xl bg-white p-6 sm:p-8 shadow-sm border border-slate-100 ${isRTL ? 'text-right' : 'text-left'} leading-relaxed text-slate-600`}>              <h2 className="text-xl font-bold text-deepBlue mb-4">
               {t('expertApply.intro.title')}
              </h2>
              <p className="mb-4">
{t('expertApply.intro.paragraph1')}              </p>
              <p className="mb-4">
{t('expertApply.intro.paragraph2')}              </p>
              <p className="text-xs font-bold text-customBlue">
{t('expertApply.intro.highlight')}              </p>
            </div>
          )}

          {/* Progress Bar */}
          <div className="mb-8">
            <div className="mb-3 flex items-center justify-between text-xs font-bold text-slate-500">
              <span>
  {t('expertApply.ui.step')} {currentStep} {t('expertApply.ui.of')} {STEPS.length}
  ({currentStepData?.label})
</span>

<span>
  {Math.round(progress)}% {t('expertApply.ui.completed')}
</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-200">
              <motion.div
                className="h-full rounded-full bg-gradient-to-l from-customBlue to-customBlue/70"
                initial={false}
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.35, ease: 'easeInOut' }}
              />
            </div>
          </div>

          {/* Step Card Container */}
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.25 }}
              className="rounded-3xl bg-white p-6 shadow-md ring-1 ring-slate-100 sm:p-8"
            >
              <div className="mb-6 border-b border-slate-100 pb-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-deepBlue/[0.07]">
                    {currentStepData && <currentStepData.icon className="text-deepBlue" size={20} />}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-400">{t('expertApply.ui.section', { number: currentStep })}</p>
                    <h3 className="text-lg font-black text-deepBlue">{currentStepData?.label}</h3>
                  </div>
                </div>
              </div>

              <div ref={errorSummaryRef}>
<ErrorSummary
  errors={errors}
  title={t('expertApply.ui.errorSummary')}
  isRTL={isRTL}
/>              </div>

              <div className="space-y-6">
                {/* ── القسم الأول | البيانات الأساسية ── */}
                {currentStepData?.id === 'basic_info' && (
                  <div className="space-y-6">
                    <TranslatedField
  label={t('expertApply.questions.fullName')} required error={errors.full_name}>
                      <Input value={form.full_name} onChange={(v: string) => set('full_name', v)} hasError={!!errors.full_name} />
                    </TranslatedField>

                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                      <TranslatedField 	label={t('expertApply.questions.country')} required error={errors.country}>
                        <CountrySelector
                          value={COUNTRIES.find(c => c.name === form.country) || null}
                          onChange={(c) => set('country', c?.name ?? '')}
                          error={errors.country}
                        />
                      </TranslatedField>
                      <TranslatedField label={t('expertApply.questions.city')} required error={errors.city}>
                        <Input value={form.city} onChange={(v: string) => set('city', v)} hasError={!!errors.city} />
                      </TranslatedField>
                    </div>

                    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                      <TranslatedField 	label={t('expertApply.questions.whatsapp')} required error={errors.whatsapp_number}>
                        <Input type="tel" value={form.whatsapp_number} onChange={(v: string) => set('whatsapp_number', v)} hasError={!!errors.whatsapp_number} dir="ltr" placeholder="+966 50 000 0000" />
                      </TranslatedField>
                      <TranslatedField 	label={t('expertApply.questions.email')} required error={errors.email}>
                        <Input type="email" value={form.email} onChange={(v: string) => set('email', v)} hasError={!!errors.email} dir="ltr" placeholder="example@domain.com" />
                      </TranslatedField>
                    </div>

                    <TranslatedField label={t('expertApply.questions.linkedin')} optional error={errors.linkedin_url}>
                      <Input type="url" value={form.linkedin_url || ''} onChange={(v: string) => set('linkedin_url', v)} hasError={!!errors.linkedin_url} dir="ltr" placeholder="https://..." />
                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم الثاني | الخلفية المهنية والأكاديمية ── */}
                {currentStepData?.id === 'professional' && (
                  <div className="space-y-6">
                    <TranslatedField label={t('expertApply.questions.primarySpecialty')} required error={errors.primary_specialty}>
                      <Input value={form.primary_specialty} onChange={(v: string) => set('primary_specialty', v)} hasError={!!errors.primary_specialty} placeholder={t('expertApply.placeholders.primarySpecialty')} />
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.academicQualification')} required error={errors.academic_qualification}>
                      <RadioGroup options={ACADEMIC_QUALIFICATION_OPTIONS} selected={form.academic_qualification} onChange={(v: string) => set('academic_qualification', v)} hasError={!!errors.academic_qualification} getLabel={getOptionLabel}/>
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.currentEmployer')} optional error={errors.current_employer}>
                      <Input value={form.current_employer || ''} onChange={(v: string) => set('current_employer', v)} hasError={!!errors.current_employer} />
                    </TranslatedField>

                    <TranslatedField	label={t('expertApply.questions.jobTitle')} required error={errors.job_title}>
                      <Input value={form.job_title} onChange={(v: string) => set('job_title', v)} hasError={!!errors.job_title} />
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.yearsOfExperience')} required error={errors.years_of_experience}>
                      <RadioGroup options={YEARS_EXPERIENCE_OPTIONS} selected={form.years_of_experience} onChange={(v: string) => set('years_of_experience', v)} hasError={!!errors.years_of_experience} getLabel={getOptionLabel} />
                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم الثالث | مجالات الخبرة ── */}
                {currentStepData?.id === 'expertise' && (
                  <div className="space-y-6">
                    <TranslatedField label={t('expertApply.questions.expertiseFields')} required error={errors.expertise_fields} hint={t('expertApply.hints.multipleChoice')}>
                   <TagPicker
  options={EXPERTISE_FIELDS}
  selected={form.expertise_fields}
  onChange={(v: string[]) => set('expertise_fields', v)}
  hasError={!!errors.expertise_fields}
  getLabel={getOptionLabel}
/>
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.expertiseLevel')} required error={errors.expertise_level}>
<RadioGroup
  options={EXPERTISE_LEVEL_OPTIONS}
  selected={form.expertise_level}
  onChange={(v: string) => set('expertise_level', v)}
  hasError={!!errors.expertise_level}
  getLabel={getOptionLabel}
/>                    </TranslatedField>

                    <TranslatedField 	label={t('expertApply.questions.toolsTechnologies')} required error={errors.tools_technologies}>
                      <Textarea value={form.tools_technologies} onChange={(v: string) => set('tools_technologies', v)} hasError={!!errors.tools_technologies} placeholder={t('expertApply.placeholders.toolsTechnologies')} dir={textDir} />
                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم الرابع | كيف يمكنك المساهمة مع EMC؟ ── */}
                {currentStepData?.id === 'roles' && (
                  <div className="space-y-6">
                    <TranslatedField label={t('expertApply.questions.contributionRoles')} required error={errors.contribution_roles} hint={t('expertApply.hints.contributionRoles')}>
<TagPicker
  options={CONTRIBUTION_ROLES}
  selected={form.contribution_roles}
  onChange={(v: string[]) => set('contribution_roles', v)}
  hasError={!!errors.contribution_roles}
  getLabel={getOptionLabel}
/>                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم الخامس | للمدربين ── */}
                {currentStepData?.id === 'trainer' && (
                  <div className="space-y-6">
                    <TranslatedField 	label={t('expertApply.questions.trainerFields')} optional hint={t('expertApply.hints.multipleChoice')}>
                      <TagPicker options={EXPERTISE_FIELDS} selected={form.trainer_fields || []} onChange={(v: string[]) => set('trainer_fields', v)} getLabel={getOptionLabel}/>
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.trainerProgramTypes')} optional hint={t('expertApply.hints.multipleChoice')}>
                      <TagPicker options={TRAINER_PROGRAM_TYPES} selected={form.trainer_program_types || []} onChange={(v: string[]) => set('trainer_program_types', v)} getLabel={getOptionLabel}/>
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.trainerTargetAudiences')} optional hint={t('expertApply.hints.multipleChoice')}>
                      <TagPicker options={TRAINER_TARGET_AUDIENCES} selected={form.trainer_target_audiences || []} onChange={(v: string[]) => set('trainer_target_audiences', v)} getLabel={getOptionLabel} />
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.trainerDeliveryMode')} optional hint={t('expertApply.hints.multipleChoice')}>
                      <TagPicker options={TRAINER_DELIVERY_MODES} selected={form.trainer_delivery_mode || []} onChange={(v: string[]) => set('trainer_delivery_mode', v)} getLabel={getOptionLabel}/>
                    </TranslatedField>

                  <TranslatedField label={t('expertApply.questions.trainerExperience')} optional>
  <RadioGroup
    options={['نعم', 'لا']}
    selected={form.trainer_has_experience ? 'نعم' : 'لا'}
    onChange={(v: string) => set('trainer_has_experience', v === 'نعم')}
    getLabel={getOptionLabel}
  />
</TranslatedField>

                    <TranslatedField label={t('expertApply.questions.trainerYearsExperience')} optional>
                      <RadioGroup options={YEARS_EXPERIENCE_OPTIONS} selected={form.trainer_years_experience || ''} onChange={(v: string) => set('trainer_years_experience', v)} getLabel={getOptionLabel} />
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.trainerPreviousCourses')} optional>
                      <Textarea value={form.trainer_previous_courses || ''} onChange={(v: string) => set('trainer_previous_courses', v)} placeholder={t('expertApply.placeholders.previousCourses')} dir={textDir}/>
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.trainerContentReadiness')} optional>
<RadioGroup
  options={TRAINER_CONTENT_READINESS_OPTIONS}
  selected={form.trainer_content_readiness || ''}
  onChange={(v: string) => set('trainer_content_readiness', v)}
  getLabel={getOptionLabel}
/>                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم السادس | للخبراء ── */}
                {currentStepData?.id === 'expert' && (
                  <div className="space-y-6">
                    <TranslatedField 	label={t('expertApply.questions.expertSpecialtyAreas')} optional>
                      <Textarea value={form.expert_specialty_areas || ''} onChange={(v: string) => set('expert_specialty_areas', v)} placeholder={t('expertApply.placeholders.expertSpecialtyAreas')} dir={textDir}/>
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.expertContributionTypes')} optional hint={t('expertApply.hints.multipleChoice')}>
<TagPicker
  options={EXPERT_CONTRIBUTION_TYPES}
  selected={form.expert_contribution_types || []}
  onChange={(v: string[]) => set('expert_contribution_types', v)}
  getLabel={getOptionLabel}
/>                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.expertAchievements')} optional>
                      <Textarea value={form.expert_achievements || ''} onChange={(v: string) => set('expert_achievements', v)} dir={textDir}/>
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.expertCertifications')} optional>
<RadioGroup
  options={['نعم', 'لا']}
  selected={form.expert_has_certifications ? 'نعم' : 'لا'}
  onChange={(v: string) => set('expert_has_certifications', v === 'نعم')}
  getLabel={getOptionLabel}
/>                    </TranslatedField>

                    {form.expert_has_certifications && (
                      <TranslatedField 	label={t('expertApply.questions.expertCertificationsDetails')} optional>
                        <Textarea value={form.expert_certifications_details || ''} onChange={(v: string) => set('expert_certifications_details', v)} dir={textDir}/>
                      </TranslatedField>
                    )}
                  </div>
                )}

                {/* ── القسم السابع | للمستشارين ── */}
                {currentStepData?.id === 'consultant' && (
                  <div className="space-y-6">
                    <TranslatedField label={t('expertApply.questions.consultantFields')} optional hint={t('expertApply.hints.multipleChoice')}>
<TagPicker
  options={CONSULTANT_FIELDS}
  selected={form.consultant_fields || []}
  onChange={(v: string[]) => set('consultant_fields', v)}
  getLabel={getOptionLabel}
/>                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.consultantTypes')} optional hint={t('expertApply.hints.multipleChoice')}>
<TagPicker
  options={CONSULTANT_TYPES}
  selected={form.consultant_types || []}
  onChange={(v: string[]) => set('consultant_types', v)}
  getLabel={getOptionLabel}
/>                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.consultantPreviousClients')} optional>
                      <Textarea value={form.consultant_previous_clients || ''} onChange={(v: string) => set('consultant_previous_clients', v)} dir={textDir}/>
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.consultantTargetClients')} optional hint={t('expertApply.hints.multipleChoice')}>
<TagPicker
  options={CONSULTANT_TARGET_CLIENTS}
  selected={form.consultant_target_clients || []}
  onChange={(v: string[]) => set('consultant_target_clients', v)}
  getLabel={getOptionLabel}
/>                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم الثامن | لمتخصصي الفعاليات والمؤتمرات ── */}
                {currentStepData?.id === 'events' && (
                  <div className="space-y-6">
                    <TranslatedField 	label={t('expertApply.questions.eventsTypes')} optional hint={t('expertApply.hints.multipleChoice')}>
<TagPicker
  options={EVENTS_TYPES}
  selected={form.events_types || []}
  onChange={(v: string[]) => set('events_types', v)}
  getLabel={getOptionLabel}
/>                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.eventsContributionAreas')} optional hint={t('expertApply.hints.multipleChoice')}>
<TagPicker
  options={EVENTS_CONTRIBUTION_AREAS}
  selected={form.events_contribution_areas || []}
  onChange={(v: string[]) => set('events_contribution_areas', v)}
  getLabel={getOptionLabel}
/>                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.eventsPreviousEvents')} optional>
                      <Textarea value={form.events_previous_events || ''} onChange={(v: string) => set('events_previous_events', v)} dir={textDir}/>
                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم التاسع | للمرشدين Mentors ── */}
                {currentStepData?.id === 'mentor' && (
                  <div className="space-y-6">
                    <TranslatedField label={t('expertApply.questions.mentorFields')} optional hint={t('expertApply.hints.multipleChoice')}>
                      <TagPicker options={MENTOR_FIELDS} selected={form.mentor_fields || []} onChange={(v: string[]) => set('mentor_fields', v)} getLabel={getOptionLabel} />
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.mentorTargetAudiences')} optional hint={t('expertApply.hints.multipleChoice')}>
                      <TagPicker options={MENTOR_TARGET_AUDIENCES} selected={form.mentor_target_audiences || []} onChange={(v: string[]) => set('mentor_target_audiences', v)} getLabel={getOptionLabel}/>
                    </TranslatedField>

                    <TranslatedField 	label={t('expertApply.questions.mentorSessionTypes')} optional hint={t('expertApply.hints.multipleChoice')}>
                      <TagPicker options={MENTOR_SESSION_TYPES} selected={form.mentor_session_types || []} onChange={(v: string[]) => set('mentor_session_types', v)} getLabel={getOptionLabel}/>
                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم العاشر | للمحكمين والمقيّمين ── */}
                {currentStepData?.id === 'evaluator' && (
                  <div className="space-y-6">
                    <TranslatedField label={t('expertApply.questions.evaluatorFields')} optional hint={t('expertApply.hints.multipleChoice')}>
                      <TagPicker options={EVALUATOR_FIELDS} selected={form.evaluator_fields || []} onChange={(v: string[]) => set('evaluator_fields', v)} getLabel={getOptionLabel} />
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.evaluatorTypes')} optional hint={t('expertApply.hints.multipleChoice')}>
                      <TagPicker options={EVALUATOR_TYPES} selected={form.evaluator_types || []} onChange={(v: string[]) => set('evaluator_types', v)} getLabel={getOptionLabel}/>
                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم الحادي عشر | المبادرات والمشاريع ── */}
                {currentStepData?.id === 'participant' && (
                  <div className="space-y-6">
                    <TranslatedField label={t('expertApply.questions.participantProjectTypes')} optional hint={t('expertApply.hints.multipleChoice')}>
                      <TagPicker options={PARTICIPANT_PROJECT_TYPES} selected={form.participant_project_types || []} onChange={(v: string[]) => set('participant_project_types', v)} getLabel={getOptionLabel}/>
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.participantContributionMethod')} optional>
                      <Textarea value={form.participant_contribution_method || ''} onChange={(v: string) => set('participant_contribution_method', v)} dir={textDir}/>
                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم الثاني عشر | التفرغ والتعاون ── */}
                {currentStepData?.id === 'availability' && (
                  <div className="space-y-6">
                    <TranslatedField label={t('expertApply.questions.availabilityTimes')} required error={errors.availability_times} hint={t('expertApply.hints.multipleChoice')}>
<TagPicker
  options={AVAILABILITY_TIMES}
  selected={form.availability_times}
  onChange={(v: string[]) => set('availability_times', v)}
  hasError={!!errors.availability_times}
  getLabel={getOptionLabel}
/>                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.availabilityLevel')} required error={errors.availability_level}>
<RadioGroup
  options={AVAILABILITY_LEVELS}
  selected={form.availability_level}
  onChange={(v: string) => set('availability_level', v)}
  hasError={!!errors.availability_level}
  getLabel={getOptionLabel}
/>                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.collaborationPreferences')} required error={errors.collaboration_preferences} hint={t('expertApply.hints.multipleChoice')}>
<TagPicker
  options={COLLABORATION_PREFERENCES}
  selected={form.collaboration_preferences}
  onChange={(v: string[]) => set('collaboration_preferences', v)}
  hasError={!!errors.collaboration_preferences}
  getLabel={getOptionLabel}
/>                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم الثالث عشر | نبذة عنك ── */}
                {currentStepData?.id === 'about' && (
                  <div className="space-y-6">
                    <TranslatedField
                      label={t('expertApply.questions.bio')}
                      required
                      error={errors.bio}
                      hint={t('expertApply.hints.bio')}
                    >
                      <Textarea value={form.bio} onChange={(v: string) => set('bio', v)} hasError={!!errors.bio} placeholder={t('expertApply.placeholders.bio')} dir={textDir} />
                    </TranslatedField>

                    <TranslatedField label={t('expertApply.questions.uniqueValue')} required error={errors.unique_value}>
                      <Textarea value={form.unique_value} onChange={(v: string) => set('unique_value', v)} hasError={!!errors.unique_value} placeholder={t('expertApply.placeholders.uniqueValue')} dir={textDir}/>
                    </TranslatedField>
                  </div>
                )}

                {/* ── القسم الرابع عشر | الموافقة والتواصل ── */}
                {currentStepData?.id === 'consent' && (
                  <div className="space-y-6">
<div className={`rounded-2xl border border-slate-200 bg-slate-50 p-6 space-y-6 ${isRTL ? 'text-right' : 'text-left'}`}>                      <TranslatedField 	label={t('expertApply.questions.agreeToContact')} required error={errors.agree_to_contact}>
                        <RadioGroup
                          options={['نعم', 'لا']}
                          selected={form.agree_to_contact ? 'نعم' : 'لا'}
                          onChange={(v: string) => set('agree_to_contact', v === 'نعم')}
                          getLabel={getOptionLabel}
                        />
                      </TranslatedField>

                      <TranslatedField label={t('expertApply.questions.agreeToStoreData')} required error={errors.agree_to_store_data}>
                        <RadioGroup
                          options={['نعم', 'لا']}
                          selected={form.agree_to_store_data ? 'نعم' : 'لا'}
                          onChange={(v: string) => set('agree_to_store_data', v === 'نعم')}
                          getLabel={getOptionLabel}
                        />
                      </TranslatedField>
                    </div>
                  </div>
                )}
              </div>

              {/* Step Navigation Controls */}
              <div className="mt-10 flex items-center justify-between border-t border-slate-100 pt-6">
                <button
                  type="button"
                  onClick={goPrev}
                  disabled={currentStep === 1 || submitting}
                  className="flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-slate-500 transition hover:bg-slate-100 disabled:invisible"
                >
{isRTL ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}                 {t('expertApply.ui.previous')}
                </button>

                {currentStep < STEPS.length ? (
                  <button
                    type="button"
                    onClick={goNext}
                    className="flex items-center gap-2 rounded-xl bg-customBlue px-8 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-deepBlue"
                  >
                    {t('expertApply.ui.next')}
{isRTL ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={submitting}
                    className="flex items-center gap-2 rounded-xl bg-green-500 px-8 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-green-600 disabled:opacity-70"
                  >
                   {submitting
  ? t('expertApply.ui.submitting')
  : t('expertApply.ui.submit')}
                    <CheckCircle2 size={16} />
                  </button>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>
    </main>
  )
}
