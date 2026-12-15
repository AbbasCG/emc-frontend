import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router'
import { ExternalLink, Link2, Loader2, Search } from 'lucide-react'
import { fetchAdminCoursesPage } from '@/api/superAdminCatalogApi'
import { linkWorkshopRequestProgram, type FlowLinkedProgram } from '@/api/workshopRequestsApi'
import { usePageAccess } from '@/contexts/PageAccessContext'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { cn } from '@/lib/utils'
import { PROGRAMS_CONSOLE_PATH, programConsolePath } from './flowFormat'
import { BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, FIELD, FOCUS, HINT, type RunFlowAction } from './flowUi'

const PROGRAM_TYPE_AR: Record<string, string> = { workshop: 'ورشة', course: 'دورة', one_session: 'جلسة واحدة', program: 'برنامج' }

type Hit = { id: number; title: string; type: string | null; status: string | null }

/** A published or archived record is never linked to a request (the server answers COURSE_NOT_LINKABLE). */
const UNLINKABLE_STATUSES = new Set(['published', 'archived'])
const isLinkableStatus = (status: string | null) => status === null || !UNLINKABLE_STATUSES.has(status)

/** The program the request is linked to: its title, its kind, and a way to open it when the viewer may open the programs console. */
export function LinkedProgramCard({ program }: { program: FlowLinkedProgram }) {
  const { canAccessPath } = usePageAccess()
  const mayOpen = canAccessPath(PROGRAMS_CONSOLE_PATH) === true
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-50 px-4 py-3 ring-1 ring-brand-200" data-testid="linked-program">
      <div className="min-w-0">
        <p className="text-[11px] font-black text-brand-700">البرنامج المرتبط بالطلب</p>
        <p className="break-words text-[14px] font-black text-deepBlue">{program.title}</p>
        {program.program_type ? <p className={HINT}>{PROGRAM_TYPE_AR[program.program_type] ?? program.program_type}</p> : null}
      </div>
      {mayOpen ?
        <Link to={programConsolePath(program.id)} className={BTN_SECONDARY}>
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          فتح البرنامج
        </Link>
      : null}
    </div>
  )
}

/**
 * «ربط بسجل موجود»: searches the programs the programs console lists (the same admin course search) and links the chosen one to the
 * request at the programs step. Creating a new draft stays the «إنشاء مسودة ورشة من الطلب» button.
 */
export function ProgramLinkPicker({
  requestId,
  expectedStep,
  busy,
  run,
}: {
  requestId: number
  expectedStep: number
  busy: boolean
  run: RunFlowAction
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const debounced = useDebouncedValue(query.trim(), 350)
  const [hits, setHits] = useState<Hit[]>([])
  const [searching, setSearching] = useState(false)
  const [searchFailed, setSearchFailed] = useState(false)
  const [chosen, setChosen] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inputId = useId()

  // Re-arm the search state during render when the query changes; the effect then only does I/O.
  const [seenQuery, setSeenQuery] = useState(debounced)
  if (seenQuery !== debounced) {
    setSeenQuery(debounced)
    setSearchFailed(false)
    setSearching(open && debounced.length >= 2)
    if (debounced.length < 2) setHits([])
  }

  useEffect(() => {
    if (!open || debounced.length < 2) return
    let alive = true
    // Only what the server will accept (WorkshopFlowService::courseLinkableBy): the API's linkable_for_workshop_request filter applies
    // the same type rule (Course::scopeListedAsWorkshop) and status rule before paging, so the 12 rows are 12 linkable ones.
    void fetchAdminCoursesPage({ search: debounced, linkable_for_workshop_request: 1, per_page: 12 }).then((page) => {
      if (!alive) return
      setSearching(false)
      if (!page) {
        setSearchFailed(true)
        setHits([])
        return
      }
      setHits(
        page.rows
          .map((r) => {
            const row = r as unknown as Record<string, unknown>
            return { id: Number(row.id), title: String(row.title ?? ''), type: typeof row.program_type === 'string' ? row.program_type : null, status: typeof row.status === 'string' ? row.status : null }
          })
          .filter((h) => h.id > 0 && h.title && isLinkableStatus(h.status)),
      )
    })
    return () => {
      alive = false
    }
  }, [open, debounced])

  async function link() {
    if (chosen === null) {
      setError('اختر البرنامج المراد ربطه.')
      return
    }
    setError(null)
    const err = await run(() => linkWorkshopRequestProgram(requestId, chosen, expectedStep))
    if (err) setError(err.message)
  }

  if (!open) {
    return (
      <button type="button" className={BTN_SECONDARY} onClick={() => setOpen(true)} disabled={busy}>
        <Link2 className="h-4 w-4" aria-hidden="true" />
        ربط بسجل موجود
      </button>
    )
  }

  return (
    <div className="space-y-3 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200 sm:p-4" data-testid="program-link-picker">
      <label htmlFor={inputId} className="block text-[13px] font-black text-deepBlue">ابحث عن البرنامج المراد ربطه</label>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          id={inputId}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setChosen(null)
          }}
          placeholder="اسم الورشة أو البرنامج (حرفان على الأقل)"
          className={cn(FIELD, 'bg-white ps-9')}
          autoComplete="off"
        />
      </div>

      <div aria-live="polite" className="min-h-5">
        {searching ?
          <p className={cn(HINT, 'inline-flex items-center gap-1.5')}><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> جارٍ البحث…</p>
        : searchFailed ?
          <p className="text-[12px] font-bold text-red-700">تعذّر البحث في البرامج. حاول مجددًا.</p>
        : debounced.length >= 2 && hits.length === 0 ?
          <p className={HINT}>لا توجد برامج مطابقة.</p>
        : null}
      </div>

      {hits.length > 0 ?
        <fieldset className="min-w-0">
          <legend className="sr-only">نتائج البحث</legend>
          <ul className="max-h-64 space-y-1.5 overflow-y-auto">
            {hits.map((h) => (
              <li key={h.id}>
                <label
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border bg-white px-3 py-2 text-right has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-customBlue/60',
                    chosen === h.id ? 'border-customBlue ring-1 ring-customBlue/40' : 'border-slate-200 hover:border-customBlue/40',
                  )}
                >
                  <input type="radio" name={`link-program-${requestId}`} className={cn('h-4 w-4 shrink-0 accent-customBlue', FOCUS)} checked={chosen === h.id} onChange={() => setChosen(h.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[13px] font-black text-deepBlue">{h.title}</span>
                    <span className="block text-[11px] font-semibold text-slate-500">
                      #{h.id}
                      {h.type ? ` · ${PROGRAM_TYPE_AR[h.type] ?? h.type}` : ''}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      : null}

      {error ? <p className="text-[12px] font-bold text-red-700" role="alert">{error}</p> : null}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN_PRIMARY} onClick={() => void link()} disabled={busy || chosen === null}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}
          ربط البرنامج بالطلب
        </button>
        <button
          type="button"
          className={BTN_QUIET}
          disabled={busy}
          onClick={() => {
            setOpen(false)
            setError(null)
          }}
        >
          إلغاء
        </button>
      </div>
    </div>
  )
}
