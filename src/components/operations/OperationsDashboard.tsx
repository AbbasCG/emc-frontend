import { motion } from 'framer-motion'
import {
  Briefcase,
  Calendar,
  ClipboardList,
  HeartHandshake,
  Megaphone,
  RefreshCw,
  ShieldQuestion,
  TrendingUp,
  Users,
} from 'lucide-react'
import { Link } from 'react-router'
import type { OperationsDashboardData } from '@/types/operations'
import { DashboardSection } from '@/components/dashboard'

/** «محتوى قيد المراجعة» opens the content planner's review queue (the old marketing board is gone). */
const MARKETING_REVIEW_QUEUE_PATH = '/dashboard/marketing/planner?view=list&reviewer_queue=1'

const queueLinks = {
  tasks: '/dashboard/admin/tasks/overdue',
  support: '/dashboard/admin/support-tickets',
  partnerships: '/dashboard/admin/partnership-requests',
  volunteers: '/dashboard/admin/volunteers',
  finance: '/dashboard/finance/program-approvals',
} as const

const todayLinks = {
  tasks: '/dashboard/admin/tasks',
  meetings: '/dashboard/admin/meetings',
} as const

function formatDashboardDate(value?: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('ar', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function Metric({
  icon: Icon,
  label,
  value,
  hint,
  to,
  accent,
}: {
  icon: React.ElementType
  label: string
  value?: number | string | null
  hint?: string
  to: string
  accent: 'blue' | 'orange'
}) {
  // API empty-payload contract: GET may return {success:true, data:{}} — every
  // count can then be undefined. Tiles must show an explicit Latin 0, never a
  // blank value and never NaN.
  const shown = value == null || (typeof value === 'number' && !Number.isFinite(value)) ? 0 : value
  const glow =
    accent === 'orange'
      ? 'shadow-[0_22px_48px_-20px_rgba(242,140,0,0.35)]'
      : 'shadow-[0_22px_48px_-20px_rgba(0,119,182,0.35)]'

  return (
    <Link to={to}>
      <motion.div
        whileHover={{ y: -4 }}
        className={[
          'relative overflow-hidden rounded-2xl bg-white p-5 ring-1 ring-deepBlue/[0.06]',
          glow,
        ].join(' ')}
      >
        <div
          className={
            accent === 'orange'
              ? 'absolute -left-10 -top-10 h-28 w-28 rounded-full bg-customOrange/15 blur-2xl'
              : 'absolute -left-10 -top-10 h-28 w-28 rounded-full bg-customBlue/15 blur-2xl'
          }
        />
        <div className="relative flex items-start justify-between gap-3">
          <Icon size={22} className={accent === 'orange' ? 'text-customOrange' : 'text-customBlue'} />
          <div className="text-right">
            <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">{label}</p>
            <p className="mt-2 font-latin text-3xl font-black tabular-nums text-deepBlue">{shown}</p>
            {hint && <p className="mt-1 text-[11px] font-semibold text-slate-500">{hint}</p>}
          </div>
        </div>
      </motion.div>
    </Link>
  )
}

export default function OperationsDashboard({ data }: { data: OperationsDashboardData }) {
  return (
    <div className="space-y-10">
      <section className="rounded-[1.35rem] border border-white/80 bg-gradient-to-bl from-deepBlue via-deepBlue to-[#152536] p-8 text-right text-white shadow-xl ring-1 ring-white/10">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-white/45">مركز العمليات</p>
        <h1 className="mt-3 text-3xl font-black leading-tight">لوحة القيادة التشغيلية</h1>
        <p className="mt-4 max-w-2xl text-sm font-semibold leading-relaxed text-white/70">
          ابدأ بما يحتاج قرارًا، ثم تابع عمل اليوم. جميع المؤشرات أدناه محسوبة من سجلات المنصة الفعلية.
        </p>
        {data.generated_at && (
          <p className="mt-3 inline-flex items-center gap-2 text-[11px] font-bold text-white/45">
            <RefreshCw size={12} aria-hidden />
            آخر قراءة: {formatDashboardDate(data.generated_at)}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Link
            to="/dashboard/admin/tasks/kanban"
            className="rounded-xl bg-customOrange px-5 py-2.5 text-xs font-black text-white shadow-lg shadow-orange-900/20"
          >
            لوحة كانبان
          </Link>
          <Link
            to="/dashboard/admin/meetings"
            className="rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-black text-white backdrop-blur-sm"
          >
            الاجتماعات
          </Link>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          icon={Users}
          label="إدارات نشطة"
          value={data.active_departments}
          to="/dashboard/admin/departments"
          accent="blue"
        />
        <Metric
          icon={ClipboardList}
          label="مهام مفتوحة"
          value={data.open_tasks}
          to="/dashboard/admin/tasks"
          accent="orange"
        />
        <Metric
          icon={TrendingUp}
          label="متأخرة"
          value={data.overdue_tasks}
          hint="تحتاج متابعة"
          to="/dashboard/admin/tasks/overdue"
          accent="orange"
        />
        <Metric
          icon={Calendar}
          label="اجتماعات قادمة"
          value={data.upcoming_meetings}
          to="/dashboard/admin/meetings"
          accent="blue"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          icon={Briefcase}
          label="طلبات شراكة"
          value={data.pending_partnership_requests}
          to="/dashboard/admin/partnership-requests"
          accent="blue"
        />
        <Metric
          icon={HeartHandshake}
          label="متطوعون"
          value={data.volunteer_applications}
          to="/dashboard/admin/volunteers"
          accent="orange"
        />
        <Metric
          icon={ShieldQuestion}
          label="تذاكر دعم"
          value={data.support_tickets_open}
          to="/dashboard/admin/support-tickets"
          accent="blue"
        />
        <Metric
          icon={Megaphone}
          label="محتوى قيد المراجعة"
          value={data.marketing_in_review}
          to={MARKETING_REVIEW_QUEUE_PATH}
          accent="orange"
        />
      </div>

      <div className="grid gap-8 xl:grid-cols-[1.15fr_0.85fr]">
        <DashboardSection title="ما يحتاج قرارًا الآن">
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-deepBlue/[0.05]">
            {(data.priority_queues?.length ?? 0) === 0 ? (
              <p className="py-10 text-center text-sm font-bold text-slate-400">لا توجد طوابير معلّقة.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-right">
                {data.priority_queues!.map((queue) => (
                  <li key={queue.key}>
                    <Link
                      to={queueLinks[queue.key]}
                      className="flex items-center gap-4 px-5 py-4 transition hover:bg-slate-50"
                    >
                      <span className="font-latin text-2xl font-black tabular-nums text-deepBlue">{queue.count}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-black text-deepBlue">{queue.label}</span>
                        {queue.urgent_count > 0 && (
                          <span className="mt-1 block text-[11px] font-bold text-rose-600">
                            {queue.urgent_count} منها جديدة أو عالية الأولوية
                          </span>
                        )}
                      </span>
                      <span className="text-xs font-black text-customBlue">فتح</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DashboardSection>

        <DashboardSection title="عمل اليوم">
          <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-deepBlue/[0.05]">
            {(data.today_items?.length ?? 0) === 0 ? (
              <p className="py-10 text-center text-sm font-bold text-slate-400">لا توجد مهام أو اجتماعات مستحقة اليوم.</p>
            ) : (
              <ul className="space-y-3 text-right">
                {data.today_items!.map((item) => (
                  <li key={item.id}>
                    <Link
                      to={todayLinks[item.key]}
                      className="block rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-100 transition hover:ring-customBlue/25"
                    >
                      <span className="block text-[10px] font-black text-customBlue">{item.kind}</span>
                      <span className="mt-1 block text-sm font-black text-deepBlue">{item.label}</span>
                      {item.at && <span className="mt-1 block text-[11px] font-bold text-slate-400">{item.at}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DashboardSection>
      </div>

      <div className="grid gap-8 xl:grid-cols-2">
        <DashboardSection title="نشاط حديث">
          <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-deepBlue/[0.05]">
            {(data.recent_activity?.length ?? 0) === 0 ? (
              <p className="py-10 text-center text-sm font-bold text-slate-400">لا يوجد نشاط مسجل بعد.</p>
            ) : (
              <ul className="space-y-3 text-right">
                {data.recent_activity!.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 text-xs font-semibold text-deepBlue ring-1 ring-slate-100"
                  >
                    <span className="text-[10px] font-bold text-slate-400">{formatDashboardDate(a.at)}</span>
                    <span className="flex-1 text-right">{a.label}</span>
                    <span className="rounded-full bg-customBlue/10 px-2 py-0.5 text-[10px] font-black text-customBlue">
                      {a.kind}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DashboardSection>

        <DashboardSection title="صحة الإدارات">
          <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-deepBlue/[0.05]">
            {(data.department_health?.length ?? 0) === 0 ? (
              <p className="py-10 text-center text-sm font-bold text-slate-400">
                يظهر المؤشر عند ربط الخادم ببيانات الإدارات.
              </p>
            ) : (
              <ul className="space-y-3">
                {data.department_health!.map((d) => (
                  <li key={d.department_id} className="text-right">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-lg font-black text-customBlue">{d.score}</span>
                      <span className="text-sm font-black text-deepBlue">{d.title}</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                      <motion.div
                        className="h-full rounded-full bg-gradient-to-l from-brand-400 to-brand-600"
                        initial={{ width: 0 }}
                        animate={{ width: `${d.score}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DashboardSection>
      </div>

      <DashboardSection title="إجراءات سريعة">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'مهامي', href: '/dashboard/admin/tasks/my', icon: ClipboardList },
            { label: 'نماذج', href: '/dashboard/admin/forms', icon: Megaphone },
            { label: 'شركاء', href: '/dashboard/admin/partners', icon: Briefcase },
            { label: 'طلب شراكة عام', href: '/partnerships/apply', icon: HeartHandshake },
          ].map((x) => (
            <Link
              key={x.href}
              to={x.href}
              className="flex items-center justify-between rounded-2xl bg-white px-5 py-4 text-sm font-black text-deepBlue shadow-sm ring-1 ring-deepBlue/[0.06] transition hover:border-customBlue/30 hover:ring-customBlue/20"
            >
              <x.icon size={18} className="text-customOrange" />
              <span>{x.label}</span>
            </Link>
          ))}
        </div>
      </DashboardSection>
    </div>
  )
}
