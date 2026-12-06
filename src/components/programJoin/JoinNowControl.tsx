import { useEffect } from 'react'
import { AlertCircle, ExternalLink, Loader2 } from 'lucide-react'
import type { JoinCardItem } from '@/api/studentProgramJoinApi'
import { useProgramJoin } from '@/hooks/useProgramJoin'
import { formatParticipantInstant } from '@/utils/programTime'
import { JOIN_PRIMARY, joinItemTitle, joinTargetOf } from './joinCardUi'

/** Codes after which the card list is out of date (the meeting ended, was cancelled, or the enrollment changed). */
const STALE_CODES = new Set(['ENDED', 'CANCELLED', 'NOT_ENROLLED', 'NO_LINK', 'EMAIL_NOT_VERIFIED'])

/**
 * «انضم الآن» for one meeting: the shared join (popup-safe, one request at a time) and the server's refusal in Arabic right under it.
 * `onJoined` runs once the server let the account in; `onStale` when the answer means the cards should be fetched again.
 */
export default function JoinNowControl({
  item,
  timezoneHint,
  onJoined,
  onStale,
  label,
}: {
  item: JoinCardItem
  timezoneHint: string | null
  /** `openedInTab` = false when the browser blocked the tab (the link is then offered here). */
  onJoined?: (openedInTab: boolean) => void
  onStale?: () => void
  label?: string
}) {
  const { busy, error, fallbackUrl, join } = useProgramJoin(onJoined)
  const title = label ?? joinItemTitle(item)

  useEffect(() => {
    if (error?.code && STALE_CODES.has(error.code)) onStale?.()
  }, [error, onStale])

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <button
        type="button"
        onClick={() => void join(joinTargetOf(item))}
        disabled={busy}
        aria-busy={busy}
        aria-label={`انضم الآن: ${title}`}
        className={JOIN_PRIMARY}
        data-testid="join-now"
      >
        {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <ExternalLink size={18} aria-hidden />}
        انضم الآن
      </button>
      {fallbackUrl ?
        <p className="text-xs font-bold leading-6 text-deepBlue" role="status" data-testid="join-fallback">
          منع المتصفح فتح اللقاء تلقائيًا.{' '}
          <a href={fallbackUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            افتح اللقاء من هنا
          </a>
        </p>
      : null}
      {error ?
        <div className="rounded-lg bg-red-50 px-3 py-2 text-right text-xs font-bold leading-6 text-red-700 ring-1 ring-red-100" role="alert" data-testid="join-error" data-code={error.code ?? undefined}>
          <p className="flex items-start gap-1.5">
            <AlertCircle size={14} className="mt-1 shrink-0" aria-hidden />
            <span>{error.message}</span>
          </p>
          {error.code === 'NOT_YET_OPEN' && error.opensAt ?
            <p data-testid="join-opens-at">يفتح الانضمام في {formatParticipantInstant(error.opensAt, timezoneHint)}</p>
          : null}
        </div>
      : null}
    </div>
  )
}
