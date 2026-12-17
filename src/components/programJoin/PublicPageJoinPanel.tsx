import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { Video } from 'lucide-react'
import { fetchProgramShare, type ProgramShare, type ShareAction, type ShareActionType } from '@/api/programJourneyApi'
import { useOptionalAuth } from '@/contexts/AuthContext'
import { resolveViewerZone } from '@/utils/programTime'
import { ShareActionArea } from './ProgramShareActions'
import { useEffectiveAction } from './shareActionUi'

/**
 * «انضم الآن» on the program's public page (`/workshops/{slug}`, `/courses/{slug}`), for a signed-in, registered participant: the SAME
 * action as the joining page `/programs/{slug}` (its share answer, GET /programs/{slug}/share, read-only; and its join,
 * `useProgramJoin` → POST /programs/{slug}/join, which checks, records attendance once and returns the meeting link). Loading the
 * page never joins: only the button does, and it is disabled while its request runs. The join sends no source: the registration's
 * source stays as it was claimed (`?via=`) at registration.
 *
 * A visitor, or a signed-in account that has not registered, sees nothing here: the page's own registration CTA stays the way in.
 */

/** Join states shown to anyone the server already lets wait or join (an active enrollment, or a payment under review). */
const ALWAYS: readonly ShareActionType[] = ['wait', 'join']
/**
 * States about the meeting shown only to a viewer with an ACTIVE registration (a visitor reads them from the page's own CTA).
 * 'unavailable' is left out: its wording speaks of registering, which the page's own CTA already says.
 */
const REGISTERED_ONLY: readonly ShareActionType[] = ['ended', 'cancelled', 'verify_email']
/** A registration that still stands (`RegistrationStatus` on the server): a cancelled one, or one still waiting for payment, does not. */
const ACTIVE_REGISTRATION: readonly string[] = ['registered', 'payment_confirmed', 'attended', 'no_show']

const NONE: ShareAction = { type: 'unavailable', labelAr: null, reasonAr: null, href: null, opensAt: null, targetCode: null }

export default function PublicPageJoinPanel({ slug }: { slug: string | null | undefined }) {
  const auth = useOptionalAuth()
  const signedIn = Boolean(auth && !auth.isLoading && auth.user)
  const location = useLocation()
  const [loaded, setLoaded] = useState<{ slug: string; share: ProgramShare } | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (!signedIn || !slug) return
    let alive = true
    fetchProgramShare(slug).then(
      (share) => {
        if (alive) setLoaded({ slug, share })
      },
      () => {
        // No answer: the page's own CTA stays; the join is never guessed.
      },
    )

    return () => {
      alive = false
    }
  }, [signedIn, slug, reload])

  const share = signedIn && slug && loaded?.slug === slug ? loaded.share : null
  // a «wait» turns into «join» by itself once its opening time passes (the same clock as /programs/{slug})
  const action = useEffectiveAction(share?.action ?? NONE)
  if (!share) return null
  const registered = ACTIVE_REGISTRATION.includes(share.viewer.registrationStatus ?? '')
  if (!ALWAYS.includes(action.type) && !(registered && REGISTERED_ONLY.includes(action.type))) return null

  const zone = resolveViewerZone(share.viewer.timezone)

  return (
    <section className="mx-auto max-w-[88rem] px-4 pb-4 pt-6 sm:px-6 lg:px-10" aria-labelledby="program-join-panel-title" data-testid="public-join-panel">
      <div className="rounded-[1.25rem] border border-line bg-white p-4 text-right shadow-emc-xs ring-1 ring-navy/5 sm:p-5">
        <h2 id="program-join-panel-title" className="mb-3 flex items-center gap-2 text-base font-black text-deepBlue">
          <Video size={18} className="text-customBlue" aria-hidden />
          الانضمام إلى اللقاء
        </h2>
        <div className="mx-auto max-w-xl">
          <ShareActionArea
            share={{ ...share, action }}
            code={null}
            here={location.pathname + location.search}
            zoneId={zone.isFallback ? null : zone.timezone}
            onRefresh={() => setReload((n) => n + 1)}
          />
        </div>
      </div>
    </section>
  )
}
