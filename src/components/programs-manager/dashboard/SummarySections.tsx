import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowLeft, CheckCircle2, Copy, ExternalLink, Radio, XCircle } from 'lucide-react'
import toast from '@/lib/toast'
import { copyText } from '@/components/operations/formAdmin/shareUrl'
import type { OverviewFocus } from '@/api/programsAttendanceOverviewApi'
import { attentionHref, type AttentionItem, type DashboardSummary, type LastFinished, type NowNextItem, type RateKpi } from '@/api/programsDashboardApi'
import type { ViewerZone } from '@/utils/programTime'
import { displayProgramPath } from '@/utils/programLinks'
import { formatCount, formatRate } from '../attendanceOverviewFilters'
import type { SectionLoad } from './dashboardLoad'
import { EmptyNote, KindPill, Panel, SectionError, SectionSkeleton, StaleNotice, StatePill, When, focusRing } from './dashboardUi'

type SummaryLoad = SectionLoad<DashboardSummary>

/** Loading / error (with retry) / content for one summary-fed section: each section says it on its own. */
function SummaryBody({ load, what, children }: { load: SummaryLoad; what: string; children: (data: DashboardSummary) => ReactNode }) {
  if (load.data === null) {
    return load.failed ? <SectionError message={`تعذّر تحميل ${what}.`} onRetry={load.retry} /> : <SectionSkeleton label={`جارٍ تحميل ${what}`} />
  }

  return (
    <div className={load.loading ? 'opacity-60 transition-opacity' : ''} aria-busy={load.loading}>
      {load.failed ? <StaleNotice onRetry={load.retry} /> : null}
      {children(load.data)}
    </div>
  )
}

// ── «نظرة سريعة» ──────────────────────────────────────────────────────────────

function rateLine(k: RateKpi, unit: string): string {
  return k.whole > 0 ? `${formatCount(k.part)} من ${formatCount(k.whole)} ${unit}` : 'لا توجد بيانات بعد'
}

function QuickCard({
  testId,
  label,
  value,
  line,
  definition,
  actionLabel,
  onAction,
}: {
  testId: string
  label: string
  value: string
  line: string
  definition: string | null
  actionLabel: string
  onAction: () => void
}) {
  return (
    <li className="min-w-0">
      <button
        type="button"
        data-testid={testId}
        onClick={onAction}
        className={`flex h-full w-full flex-col items-start gap-1 rounded-xl border border-navy/8 bg-white p-3 text-right transition hover:-translate-y-0.5 hover:border-customBlue/40 hover:shadow-sm ${focusRing}`}
      >
        <span className="text-[11px] font-black text-navy/60">{label}</span>
        <span className="text-2xl font-black tabular-nums text-navy">{value}</span>
        <span className="text-[11px] font-bold text-navy/65" data-testid={`${testId}-line`}>{line}</span>
        {definition ? <span className="text-[10px] font-medium leading-relaxed text-navy/45">{definition}</span> : null}
        <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[11px] font-black text-customBlue">
          {actionLabel} <ArrowLeft size={12} aria-hidden />
        </span>
      </button>
    </li>
  )
}

export function QuickCardsSection({ load, onOpenPrograms }: { load: SummaryLoad; onOpenPrograms: (focus: OverviewFocus | null) => void }) {
  return (
    <Panel id="pmd-quick" testId="pmd-quick" eyebrow="نظرة سريعة" title="أرقام الفترة المختارة" note="تتبع الفترة ونوع البرنامج والمدرب المختارة أعلاه.">
      <SummaryBody load={load} what="الأرقام">
        {(d) => {
          const k = d.kpis
          return (
            <ul className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 xl:grid-cols-4">
              <QuickCard
                testId="kpi-upcoming"
                label="برامج قادمة"
                value={formatCount(k.upcomingPrograms.count)}
                line={k.upcomingPrograms.count > 0 ? 'لها لقاء لم يبدأ بعد' : 'لا برامج قادمة في هذه الفترة'}
                definition={k.upcomingPrograms.definition}
                actionLabel="عرض البرامج القادمة"
                onAction={() => onOpenPrograms('upcoming')}
              />
              <QuickCard
                testId="kpi-registrations"
                label="تسجيلات مؤكَّدة"
                value={formatCount(k.confirmedRegistrations.count)}
                line={k.confirmedRegistrations.count > 0 ? 'في البرامج المطابقة للفلاتر' : 'لا توجد بيانات بعد'}
                definition={k.confirmedRegistrations.definition}
                actionLabel="عرض البرامج"
                onAction={() => onOpenPrograms(null)}
              />
              <QuickCard
                testId="kpi-attendance"
                label="نسبة الحضور"
                value={formatRate(k.attendance.rate)}
                line={rateLine(k.attendance, 'مسجّلًا')}
                definition={k.attendance.definition}
                actionLabel="عرض البرامج"
                onAction={() => onOpenPrograms(null)}
              />
              <QuickCard
                testId="kpi-evaluations"
                label="نسبة الاستجابة للتقييم"
                value={formatRate(k.evaluationResponse.rate)}
                line={rateLine(k.evaluationResponse, 'دعوة أُرسلت')}
                definition={k.evaluationResponse.definition}
                actionLabel="عرض البرامج المقيَّمة"
                onAction={() => onOpenPrograms('evaluations')}
              />
            </ul>
          )
        }}
      </SummaryBody>
    </Panel>
  )
}

// ── «الآن والقادم» ────────────────────────────────────────────────────────────

/** Copies the program's joining page (/programs/{slug}); when the browser refuses the clipboard the address is shown in its own field to copy by hand. */
async function copyShare(url: string, onManual: () => void) {
  const ok = await copyText(url)
  if (ok) {
    toast.success('تم نسخ رابط الانضمام')
    return
  }
  onManual()
  toast.error('تعذّر النسخ تلقائيًا. الرابط ظاهر في الحقل، انسخه بيدك (Ctrl+C).')
}

function Readiness({ readiness }: { readiness: NowNextItem['readiness'] }) {
  return (
    <div className="space-y-1.5">
      <p className="flex flex-wrap items-center gap-2 text-[11px] font-black text-navy/60">
        الجاهزية:
        {readiness.ready ? <StatePill tone="green" testId="readiness-state">جاهز</StatePill> : <StatePill tone="amber" testId="readiness-state">يحتاج إكمالًا</StatePill>}
      </p>
      {readiness.checks.length > 0 ? (
        <ul className="grid gap-1 sm:grid-cols-2" aria-label="قائمة الجاهزية">
          {readiness.checks.map((c) => (
            <li key={`${c.key}-${c.label}`} className="flex min-w-0 items-center gap-1.5 text-[12px] font-bold text-navy/80" data-testid={`check-${c.key}`}>
              {c.ok ? <CheckCircle2 size={14} className="shrink-0 text-emerald-600" aria-hidden /> : <XCircle size={14} className="shrink-0 text-rose-600" aria-hidden />}
              <span className="min-w-0 break-words">{c.label}</span>
              <span className={`shrink-0 text-[11px] font-black ${c.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{c.ok ? 'مكتمل' : 'ناقص'}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function MeetingCard({ item, live, zone, linkState }: { item: NowNextItem; live: boolean; zone: ViewerZone; linkState: unknown }) {
  const [manual, setManual] = useState(false)
  const o = item.occurrence

  return (
    <article className={`min-w-0 space-y-3 rounded-xl border p-3 ${live ? 'border-emerald-300 bg-emerald-50/40' : 'border-navy/8 bg-white'}`} data-testid={live ? 'now-live' : 'now-next'}>
      <div className="flex flex-wrap items-center gap-1.5">
        {live ? (
          <StatePill tone="green" testId="live-badge"><Radio size={11} aria-hidden /> يجري الآن</StatePill>
        ) : (
          <StatePill tone="slate">القادم</StatePill>
        )}
        <KindPill kind={item.kind} />
      </div>
      <div className="min-w-0">
        <h3 className="break-words text-[14px] font-black text-navy">{item.title}</h3>
        <p className="text-[11px] font-semibold text-navy/55">
          {o.title ?? (item.kind === 'course' && o.sequence > 0 ? `اللقاء ${o.sequence}` : 'اللقاء')}
          {' · '}
          {item.instructor ? item.instructor.name : 'بلا مدرب'}
        </p>
      </div>
      <When start={o.startsAt} end={o.endsAt} zone={zone} testId="meeting-when" />
      <dl className="grid gap-1 text-[11px] font-semibold text-navy/65">
        <div className="flex flex-wrap gap-1">
          <dt>المسجّلون المؤكَّدون:</dt>
          <dd className="font-black tabular-nums text-navy">{formatCount(item.registered)}</dd>
        </div>
        {o.joinOpensAt || o.joinClosesAt ? (
          <div className="space-y-0.5">
            <dt className="sr-only">نافذة الانضمام</dt>
            {o.joinOpensAt ? <dd><When start={o.joinOpensAt} zone={zone} prefix="يُفتح الانضمام:" /></dd> : null}
            {o.joinClosesAt ? <dd><When start={o.joinClosesAt} zone={zone} prefix="يُغلق الانضمام:" /></dd> : null}
          </div>
        ) : null}
      </dl>
      <Readiness readiness={item.readiness} />
      <div className="flex flex-wrap gap-2">
        <Link
          to={item.detailsPath}
          state={linkState}
          className={`inline-flex min-h-[2.25rem] items-center gap-1 rounded-lg bg-navy px-3 py-1.5 text-[11px] font-black text-white hover:bg-navy/90 ${focusRing}`}
        >
          فتح التفاصيل <ExternalLink size={11} aria-hidden />
        </Link>
        {item.shareUrl ? (
          <>
            <a
              href={item.shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="open-program-page"
              className={`inline-flex min-h-[2.25rem] items-center gap-1 rounded-lg border border-navy/12 px-3 py-1.5 text-[11px] font-black text-navy hover:bg-slate-50 ${focusRing}`}
            >
              {item.kind === 'course' ? 'فتح صفحة الانضمام للدورة' : 'فتح صفحة الانضمام للورشة'} <ExternalLink size={11} aria-hidden />
              <span className="sr-only">: {item.title} (في تبويب جديد)</span>
            </a>
            <button
              type="button"
              onClick={() => void copyShare(item.shareUrl ?? '', () => setManual(true))}
              className={`inline-flex min-h-[2.25rem] items-center gap-1 rounded-lg border border-navy/12 px-3 py-1.5 text-[11px] font-black text-navy hover:bg-slate-50 ${focusRing}`}
            >
              <Copy size={11} aria-hidden /> نسخ رابط الانضمام
            </button>
          </>
        ) : (
          <span className="self-center text-[11px] font-semibold text-navy/45">لا رابط انضمام متاح</span>
        )}
      </div>
      {manual && item.shareUrl ? (
        <input
          readOnly
          dir="ltr"
          value={displayProgramPath(item.shareUrl)}
          title={item.shareUrl}
          aria-label={`رابط الانضمام — ${item.title}`}
          onFocus={(e) => e.currentTarget.select()}
          onCopy={(e) => {
            // the field shows the readable address; a copy from it still gives the real (percent-encoded) one
            e.clipboardData.setData('text/plain', item.shareUrl ?? '')
            e.preventDefault()
          }}
          className={`h-9 w-full min-w-0 rounded-lg border border-navy/12 bg-white px-2 text-[12px] font-semibold text-navy ${focusRing}`}
        />
      ) : null}
    </article>
  )
}

export function NowNextSection({ load, zone, linkState }: { load: SummaryLoad; zone: ViewerZone; linkState: unknown }) {
  return (
    <Panel id="pmd-now" testId="pmd-now" eyebrow="الآن والقادم" title="ما الذي يجري الآن، وما التالي؟" note="لا يتأثر بفترة التاريخ؛ يتبع نوع البرنامج والمدرب فقط.">
      <SummaryBody load={load} what="اللقاءات الحالية والقادمة">
        {(d) => {
          const { live, next } = d.nowNext
          if (!live && !next) return <EmptyNote message="لا لقاء يجري الآن ولا لقاء قادم" hint="ستظهر هنا اللقاءات فور جدولتها." />
          return (
            <div className="grid gap-3 lg:grid-cols-2">
              {live ? <MeetingCard item={live} live zone={zone} linkState={linkState} /> : <p className="rounded-xl bg-slate-50 px-3 py-3 text-[12px] font-bold text-navy/55">لا لقاء يجري الآن.</p>}
              {next ? <MeetingCard item={next} live={false} zone={zone} linkState={linkState} /> : <p className="rounded-xl bg-slate-50 px-3 py-3 text-[12px] font-bold text-navy/55">لا لقاء قادم مجدول.</p>}
            </div>
          )
        }}
      </SummaryBody>
    </Panel>
  )
}

// ── «يحتاج متابعة» ────────────────────────────────────────────────────────────

const ATTENTION_PREVIEW = 6

/** What the row is about (short badge) and its one primary action, by type. */
const ATTENTION_COPY: Record<AttentionItem['type'], { badge: string; action: string }> = {
  missing_join_link: { badge: 'رابط الانضمام', action: 'إضافة رابط الانضمام' },
  instructor_invitation_pending: { badge: 'دعوة المدرّب', action: 'متابعة دعوة المدرّب' },
  sheet_pending: { badge: 'كشف الحضور', action: 'اعتماد كشف الحضور' },
  evaluation_send_failed: { badge: 'إرسال التقييم', action: 'مراجعة الإرسال' },
  other: { badge: 'متابعة', action: 'فتح التفاصيل' },
}

function AttentionRow({ item, zone, linkState }: { item: AttentionItem; zone: ViewerZone; linkState: unknown }) {
  const high = item.severity === 'high'
  const copy = ATTENTION_COPY[item.type]

  return (
    <li
      data-testid={`attention-row-${item.type}-${item.courseId}`}
      className={`flex min-w-0 flex-col gap-2 rounded-lg border border-r-[3px] px-3 py-2 sm:flex-row sm:items-center sm:justify-between ${high ? 'border-rose-200 border-r-rose-500 bg-rose-50/40' : 'border-amber-200 border-r-amber-500 bg-amber-50/30'}`}
    >
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 flex-wrap items-center gap-1.5">
          <StatePill tone={high ? 'rose' : 'amber'}>{high ? 'عاجل' : 'متوسط'}</StatePill>
          <StatePill tone="slate">{copy.badge}</StatePill>
          <span className="min-w-0 break-words text-[12px] font-black text-navy">{item.label}</span>
          {item.count !== null && item.count > 0 ? <span className="text-[11px] font-black tabular-nums text-navy/65">({formatCount(item.count)})</span> : null}
        </p>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 text-[11px] font-semibold text-navy/60">
          <span className="min-w-0 break-words">{item.kind === 'workshop' ? 'ورشة' : 'دورة'} · {item.title}</span>
          <When start={item.dueAt} zone={zone} prefix="الموعد:" compact />
        </div>
      </div>
      <Link
        to={attentionHref(item)}
        state={linkState}
        data-testid={`attention-${item.type}-${item.courseId}`}
        className={`inline-flex min-h-[2.25rem] shrink-0 items-center justify-center gap-1 self-start rounded-lg bg-navy px-3 py-1.5 text-[11px] font-black text-white hover:bg-navy/90 sm:self-center ${focusRing}`}
      >
        {copy.action}
        <span className="sr-only"> — {item.title}</span>
        <ArrowLeft size={11} aria-hidden />
      </Link>
    </li>
  )
}

function AttentionList({ items, total, zone, linkState }: { items: AttentionItem[]; total: number; zone: ViewerZone; linkState: unknown }) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, ATTENTION_PREVIEW)
  const more = total - items.length

  return (
    <>
      <ul className="space-y-1.5" aria-label="عناصر تحتاج متابعة" id="pmd-attention-list">
        {shown.map((item, i) => <AttentionRow key={`${item.type}-${item.courseId}-${item.occurrenceId ?? 'p'}-${i}`} item={item} zone={zone} linkState={linkState} />)}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {items.length > ATTENTION_PREVIEW ? (
          <button
            type="button"
            onClick={() => setAll((v) => !v)}
            aria-expanded={all}
            aria-controls="pmd-attention-list"
            className={`min-h-9 rounded-md px-1 text-[12px] font-black text-customBlue hover:underline ${focusRing}`}
            data-testid="attention-toggle"
          >
            {all ? 'عرض أقل' : `عرض الكل (${formatCount(items.length)})`}
          </button>
        ) : null}
        {more > 0 ? <p className="text-[12px] font-black text-navy/60" data-testid="attention-more">+{formatCount(more)} أخرى</p> : null}
      </div>
    </>
  )
}

export function AttentionSection({ load, zone, linkState }: { load: SummaryLoad; zone: ViewerZone; linkState: unknown }) {
  return (
    <Panel id="pmd-attention" testId="pmd-attention" eyebrow="يحتاج متابعة" title="ما الذي يحتاج تدخلك؟" note="لا تتأثر بفترة التاريخ؛ تتبع نوع البرنامج والمدرب فقط.">
      <SummaryBody load={load} what="ما يحتاج متابعة">
        {(d) => (d.attention.items.length === 0
          ? <EmptyNote message="لا شيء يحتاج متابعة الآن" />
          : <AttentionList items={d.attention.items} total={d.attention.total} zone={zone} linkState={linkState} />)}
      </SummaryBody>
    </Panel>
  )
}

// ── «آخر برنامج انتهى» ────────────────────────────────────────────────────────

function Num({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-slate-50 px-2 py-2 text-center" data-testid={testId}>
      <dt className="text-[10px] font-bold text-navy/55">{label}</dt>
      <dd className="text-[15px] font-black tabular-nums text-navy">{value}</dd>
    </div>
  )
}

function LastFinishedReport({ p, zone, linkState }: { p: LastFinished; zone: ViewerZone; linkState: unknown }) {
  const ev = p.evaluation

  return (
    <div className="space-y-4" data-testid="last-finished">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <KindPill kind={p.kind} />
          {p.course?.partial ? <StatePill tone="amber" testId="partial-badge">بيانات جزئية</StatePill> : null}
        </div>
        <h3 className="mt-1.5 break-words text-[14px] font-black text-navy">{p.title}</h3>
        <p className="text-[11px] font-semibold text-navy/55">{p.instructor ? p.instructor.name : 'بلا مدرب'}</p>
        <div className="mt-1 space-y-0.5">
          <When start={p.firstStartsAt} zone={zone} prefix="بدأ:" />
          <When start={p.lastEndsAt} zone={zone} prefix="انتهى:" />
        </div>
      </div>

      {p.workshop ? (
        <dl className="grid grid-cols-3 gap-2">
          <Num label="المسجّلون المؤكَّدون" value={formatCount(p.registered)} />
          <Num label="حاضر تلقائيًا" value={formatCount(p.workshop.presentAuto)} testId="lf-present-auto" />
          <Num label="لم ينضم" value={formatCount(p.workshop.notJoined)} testId="lf-not-joined" />
        </dl>
      ) : null}

      {p.course ? (
        <div className="space-y-2">
          <dl className="grid grid-cols-2 gap-2">
            <Num label="المسجّلون المؤكَّدون" value={formatCount(p.registered)} />
            <Num label="أشخاص فريدون حضروا" value={formatCount(p.course.uniqueAttendees)} />
          </dl>
          {p.course.partial ? (
            <p className="text-[11px] font-bold text-amber-800">
              بيانات جزئية: {formatCount(p.course.sheetsPending)} كشف بانتظار الحفظ؛ لا تُحسب أرقام لقاء قبل اعتماد كشفه.
            </p>
          ) : null}
          <ul className="space-y-1.5" aria-label="لقاءات الدورة">
            {p.course.meetings.map((m) => (
              <li key={m.occurrenceId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy/8 px-3 py-2" data-testid={`lf-meeting-${m.occurrenceId}`}>
                <span className="min-w-0">
                  <span className="block text-[12px] font-black text-navy">{m.title ?? `اللقاء ${m.sequence}`}</span>
                  <When start={m.startsAt} end={m.endsAt} zone={zone} />
                </span>
                {m.confirmed ? (
                  <span className="text-[12px] font-bold text-navy/75">
                    حاضر <span className="font-black tabular-nums text-emerald-700">{formatCount(m.present ?? 0)}</span>
                    {' · '}
                    غائب <span className="font-black tabular-nums text-rose-700">{formatCount(m.absent ?? 0)}</span>
                  </span>
                ) : (
                  <StatePill tone="amber">بانتظار حفظ الكشف</StatePill>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="space-y-1 rounded-xl border border-navy/8 p-3" data-testid="lf-evaluation">
        <p className="flex flex-wrap items-center gap-2 text-[12px] font-black text-navy">
          التقييم
          {ev.stateLabel ? <StatePill tone="slate">{ev.stateLabel}</StatePill> : null}
        </p>
        <p className="text-[12px] font-bold text-navy/70">
          {ev.sent > 0
            ? `أجاب ${formatCount(ev.answered)} من ${formatCount(ev.sent)} دعوة أُرسلت (${formatRate(ev.rate)})`
            : 'لم تُرسل دعوات تقييم بعد'}
        </p>
        {ev.endsAt ? <When start={ev.endsAt} zone={zone} prefix="يُغلق التقييم:" /> : null}
      </div>

      <Link
        to={p.detailsPath}
        state={linkState}
        className={`inline-flex min-h-[2.25rem] items-center gap-1 rounded-lg bg-navy px-3 py-1.5 text-[11px] font-black text-white hover:bg-navy/90 ${focusRing}`}
      >
        عرض التقرير الكامل <ArrowLeft size={11} aria-hidden />
      </Link>
    </div>
  )
}

export function LastFinishedSection({ load, zone, linkState }: { load: SummaryLoad; zone: ViewerZone; linkState: unknown }) {
  return (
    <Panel id="pmd-last" testId="pmd-last" eyebrow="آخر برنامج انتهى" title="كيف انتهى آخر برنامج؟" note="من البرامج المطابقة للفلاتر (الفترة ضمنها).">
      <SummaryBody load={load} what="آخر برنامج انتهى">
        {(d) => (d.lastFinished
          ? <LastFinishedReport p={d.lastFinished} zone={zone} linkState={linkState} />
          : <EmptyNote message="لا برنامج انتهى في هذه الفترة" hint="غيّر الفترة أو الفلاتر لعرض برنامج آخر." />)}
      </SummaryBody>
    </Panel>
  )
}
