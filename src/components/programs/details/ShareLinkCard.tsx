import { useRef, type ClipboardEvent, type ReactNode } from 'react'
import { Copy, ExternalLink, Link2, MessageCircle } from 'lucide-react'
import toast from '@/lib/toast'
import { copyText } from '@/components/operations/formAdmin/shareUrl'
import { meetingShareUrl, type AdminProgramOverview } from '@/api/programAdminApi'
import { absolutePublicUrl, displayProgramPath, programPath, whatsAppShareUrl } from '@/utils/programLinks'
import { SaGlassCard } from '@/pages/super-admin/crud/shared/SuperAdminPrimitives'
import { formatInZone } from '@/utils/userTimezone'
import { Pill } from './detailsUi'
import { meetingName } from './detailsFormat'

/** Copies `url` and says so. When the browser refuses the clipboard, the address is selected in its own field so it can be copied by hand. */
async function copyWithFeedback(url: string, field: HTMLInputElement | null) {
  const ok = await copyText(url)
  if (ok) {
    toast.success('تم نسخ الرابط')

    return
  }
  field?.focus()
  field?.select()
  toast.error('تعذّر النسخ تلقائيًا. حُدِّد الرابط، انسخه بيدك (Ctrl+C).')
}

/** A copy from the readable field still puts the REAL (percent-encoded) address on the clipboard. */
function copyRealUrl(url: string) {
  return (e: ClipboardEvent<HTMLInputElement>) => {
    e.clipboardData.setData('text/plain', url)
    e.preventDefault()
  }
}

const ACTION_BTN =
  'inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-[13px] font-black shadow-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'

/**
 * One address: its name is the visible link (opens the page in a new tab); the field shows the readable path (`/programs/{slug}`, no
 * origin, normal font so Arabic letters join), and both «نسخ» and a
 * manual copy from the field give the real one (the same as copying it from the browser's address bar).
 */
function LinkRow({
  name,
  openLabel,
  url,
  hint,
  buttonLabel,
  fieldLabel,
  extra,
  testId,
}: {
  name: string
  openLabel: string
  url: string
  hint?: string
  buttonLabel: string
  fieldLabel: string
  extra?: ReactNode
  testId?: string
}) {
  const field = useRef<HTMLInputElement>(null)

  return (
    <div className="space-y-1.5" data-testid={testId}>
      <p className="text-[12px] font-black text-deepBlue">
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-customBlue underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-customBlue"
          data-testid={testId ? `${testId}-open` : undefined}
        >
          <span>{name}</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          <span className="sr-only">({openLabel}، في تبويب جديد)</span>
        </a>
        {hint ? <span className="mr-2 font-semibold text-deepBlue/50">{hint}</span> : null}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <input
          ref={field}
          readOnly
          dir="ltr"
          value={displayProgramPath(url)}
          title={url}
          aria-label={fieldLabel}
          onFocus={(e) => e.currentTarget.select()}
          onCopy={copyRealUrl(url)}
          className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-left text-[13px] font-semibold text-deepBlue outline-none focus:border-customBlue focus:ring-4 focus:ring-sky-100"
        />
        <button
          type="button"
          onClick={() => void copyWithFeedback(url, field.current)}
          className={`${ACTION_BTN} bg-customBlue text-white hover:brightness-105 focus-visible:outline-customBlue`}
        >
          <Copy className="h-4 w-4" aria-hidden />
          {buttonLabel}
        </button>
        {extra}
      </div>
    </div>
  )
}

/**
 * «رابط التسجيل والانضمام»: the one address to hand out, the program's joining page `/programs/{slug}` (copied real, percent-encoded; shown
 * readable). A visitor registers from it (it leads to the public page's enrolment), a registered participant joins from it when the
 * meeting opens, and that join records the attendance. It is never the external meeting link. For a course, every meeting also has its
 * own joining address `/programs/{slug}/sessions/{code}`.
 */
export default function ShareLinkCard({ overview }: { overview: AdminProgramOverview }) {
  const { program, share, schedule } = overview
  // THE link to hand out, the same for the name, the field, «نسخ الرابط» and WhatsApp (+ ?src=wa): the joining page `/programs/{slug}`,
  // absolute, as the server sends it (`program_url`); without it, built here by the same function from the stored slug. Never the public
  // `/workshops/{slug}` page: that page has no join button, so a shared link would not let a participant join or be marked present.
  // a server address with no program segment (`/programs` from an empty slug) is no link at all
  const fromServer = share.programUrl && /\/programs\/[^/?#]+/.test(share.programUrl) ? share.programUrl : null
  const url = fromServer ?? (program.slug.trim() ? absolutePublicUrl(programPath(program.slug.trim())) : null)
  // every meeting address is built on the same joining page
  const meetingBase = url
  const registrationLabel = share.registrationStatusLabel ?? (share.registrationIsOpen ? 'التسجيل مفتوح' : 'التسجيل مغلق')
  const meetings = program.kind === 'course' ? schedule.occurrences : []
  const openLabel = program.kind === 'course' ? 'فتح صفحة الانضمام للدورة' : 'فتح صفحة الانضمام للورشة'
  const programName = program.title.trim() || openLabel

  return (
    <SaGlassCard className="mx-auto w-full max-w-3xl p-4 sm:p-6" glow="orange">
      <section aria-labelledby="share-card-title" className="relative space-y-4 text-right">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="share-card-title" className="flex items-center gap-2 text-[16px] font-black text-deepBlue">
            <Link2 className="h-5 w-5 text-customOrange" aria-hidden />
            رابط التسجيل والانضمام
          </h2>
          <Pill tone={share.registrationIsOpen ? 'green' : 'rose'}>{registrationLabel}</Pill>
        </div>

        {url ? (
          <LinkRow
            name={programName}
            openLabel={openLabel}
            url={url}
            buttonLabel="نسخ الرابط"
            fieldLabel="رابط البرنامج"
            testId="program-share-link"
            extra={
              <a
                href={whatsAppShareUrl(program.title, url)}
                target="_blank"
                rel="noopener noreferrer"
                className={`${ACTION_BTN} bg-emerald-600 text-white hover:brightness-105 focus-visible:outline-emerald-600`}
                data-testid="share-whatsapp"
              >
                <MessageCircle className="h-4 w-4" aria-hidden />
                مشاركة عبر واتساب
              </a>
            }
          />
        ) : (
          <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-[12px] font-semibold text-deepBlue/60">
            لا يتوفر رابط للمشاركة بعد: يظهر الرابط حين يُنشَر البرنامج ويُعتمد ماليًا.
          </p>
        )}

        {meetings.length > 0 ? (
          <div className="space-y-3 border-t border-slate-200/70 pt-4" data-testid="meeting-links">
            <p className="text-[12px] font-black text-deepBlue/70">روابط اللقاءات (لكل لقاء رابطه)</p>
            {meetings.map((o) => {
              const link = meetingShareUrl(meetingBase, o.code)
              const m = formatInZone(o.startsAtUtc, 'Europe/Amsterdam', o.endsAtUtc)

              return link ? (
                <LinkRow
                  key={o.id}
                  name={meetingName(o)}
                  openLabel="فتح صفحة اللقاء"
                  hint={m ? `${m.dayName} ${m.dateLabel} · ${m.startLabel}` : undefined}
                  url={link}
                  buttonLabel="نسخ رابط اللقاء"
                  fieldLabel={`رابط ${meetingName(o)}`}
                  testId={`meeting-share-${o.code}`}
                />
              ) : null
            })}
          </div>
        ) : null}

        <p className="text-[11px] font-semibold leading-relaxed text-deepBlue/50">
          يفتح الرابط صفحة الانضمام: يسجّل منها الزائر، وينضم منها المسجَّل حين يحين الموعد فيُسجَّل حضوره تلقائيًا. رابط الاجتماع الخارجي لا يظهر لأحد قبل ذلك.
        </p>
      </section>
    </SaGlassCard>
  )
}
