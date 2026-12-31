import { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import { useParams, Link, useNavigate, useLocation } from 'react-router'
import { useTranslation } from 'react-i18next'
import { CheckCircle, Loader2 } from 'lucide-react'
import { hasEnrollIntentHost, setEnrollIntent } from '@/lib/enrollIntent'
import { resolvePriceZone, trackFunnelEvent } from '@/lib/funnelEvents'
import {
  buildPublicLoginHref,
} from '@/utils/publicEnrollAuth'
import {
  fetchPublicLearningPath,
  fetchEnrollmentStatus,
  enrollInLearningPath,
  checkoutLearningPath,
  type LearningPath,
  type EnrollmentStatus,
} from '../api/learningPathsApi'
import { useAuth } from '../contexts/AuthContext'
import PublicSeo from '@/components/public/PublicSeo'
import LearningPathDetailView from '@/components/public/learning-path-detail/LearningPathDetailView'
import { UNDER_REVIEW_LABEL, UNDER_REVIEW_NOTICE } from '@/utils/publicCourseDetailCta'
import { absolutePublicUrl, learningPathPublicPath } from '@/utils/programLinks'
import { learningPathEffectivePrice } from '@/utils/learningPathPrice'
import toast from '@/lib/toast'
import { copyText } from '@/components/operations/formAdmin/shareUrl'
import { captureViaVisit } from '@/api/sourceClaimsApi'
import { useScheduleNow } from '@/hooks/useScheduleNow'
import { resolveProgramSchedule } from '@/utils/programSchedule'
import {
  PROGRAM_ENDED_ERROR_CODE,
  PROGRAM_ENDED_REGISTRATION_LABEL_AR,
  programEndedErrorMessage,
  programRegistrationClosedReason,
} from '@/utils/programRegistration'

/**
 * EMC-WEB-001 §6.2 — the track detail template.
 *
 * Section order is the spec's order, and nothing here is decorative:
 *   1  رأس الصفحة    — name · transformation sentence · months + weekly load · «تسجيل مفتوح»
 *   2  صندوق الشراء  — price · ValueBreakdown · seats · ONE primary action · promise · refund
 *   3  لمن هذا المسار — personas + a frank «ليس لك إذا…»
 *   4  رحلتك شهراً بشهر — the month-by-month rail (the centrepiece)
 *   5  ماذا يحمل خريج المسار — outcomes + certificate
 *   6  the professional-outcome statement, verbatim between hairlines
 *   7  certificate · FAQ · closing CTA
 *
 * §1.3 governs the whole page: a paid product shows NO dates — «تسجيل مفتوح»
 * instead — and the only urgency is a real remaining-seat count. Every block
 * below is fed by real API fields; when a field is absent the block is absent
 * too. Nothing is invented and «قريباً» is never written.
 */

export default function LearningPathDetail() {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const { t } = useTranslation()
  const { user, isLoading: authLoading } = useAuth()
  const claimsSignedIn = !authLoading && Boolean(user)
  const [path, setPath] = useState<LearningPath | null>(null)
  const [loading, setLoading] = useState(true)
  const [enrollStatus, setEnrollStatus] = useState<EnrollmentStatus>({ enrolled: false, enrollment: null })
  const [enrolling, setEnrolling] = useState(false)
  const [enrollMsg, setEnrollMsg] = useState<string | null>(null)
  /** The server refused the enrolment because the path has ended (422 program_ended, e.g. the page stayed open across the end). */
  const [serverEnded, setServerEnded] = useState(false)
  const nowMs = useScheduleNow()

  // Re-arm the loading state during render when the route slug changes (react.dev
  // "adjusting state when a prop changes"). On mount the effect only re-set the already
  // initial `true`, so seeding `seen` with the current slug keeps behaviour identical.
  const [seenSlug, setSeenSlug] = useState(slug)
  if (seenSlug !== slug) {
    setSeenSlug(slug)
    setServerEnded(false)
    if (slug) setLoading(true)
  }

  useEffect(() => {
    if (!slug) return
    fetchPublicLearningPath(slug).then((data) => {
      if (!data) navigate('/learning-paths', { replace: true })
      else setPath(data)
      setLoading(false)
    })
  }, [slug, navigate])

  // §17 — product_view for the track. `setPath` writes once per slug, so this
  // object identity is the natural once-per-product guard: enrollment-status
  // refreshes and re-renders can never repeat it. Side-effect only, no state
  // writes (effects law).
  useEffect(() => {
    if (!path) return
    trackFunnelEvent('product_view', {
      product_id: path.slug,
      type: 'track',
      price_zone: resolvePriceZone(),
    })
  }, [path])

  // «مصدر رابط التسجيل»: a platform link (`?via=CODE`) opened on this path is remembered for THIS path (by id), so the enrolment or
  // checkout started here — also after the login / sign-up detour or a cancelled payment — sends it as `source_code`.
  const pathId = path?.id
  const locationSearch = location.search
  useEffect(() => {
    if (typeof pathId === 'number') captureViaVisit('path', pathId, locationSearch, claimsSignedIn)
  }, [pathId, locationSearch, claimsSignedIn])

  /** Imperative re-check after enrolling — called from an event handler. */
  const refreshEnrollStatus = useCallback(async () => {
    if (!slug || !user) return
    const status = await fetchEnrollmentStatus(slug)
    setEnrollStatus(status)
  }, [slug, user])

  useEffect(() => {
    if (!slug || !user) return
    let alive = true
    void (async () => {
      const status = await fetchEnrollmentStatus(slug)
      if (alive) setEnrollStatus(status)
    })()
    return () => {
      alive = false
    }
  }, [slug, user])

  // an ended path (its schedule, or the server's refusal) is closed whatever enrollment_open says: the one rule of every program
  const pathEnded = serverEnded || (path != null && resolveProgramSchedule(path, nowMs).status === 'ended')

  const handleEnroll = async () => {
    if (!slug || pathEnded) return
    trackFunnelEvent('path_enroll_click', { slug })
    if (!user) {
      // In-context QuickJoin (3 fields, auto-enroll) — /login only if the host is absent.
      if (path && hasEnrollIntentHost()) {
        setEnrollIntent({
          kind: 'path',
          slug,
          title: path.title,
          isFree: (learningPathEffectivePrice(path) ?? 0) === 0,
          id: path.id,
          price: learningPathEffectivePrice(path) ?? undefined,
        })
        return
      }
      navigate(buildPublicLoginHref(location.pathname))
      return
    }
    setEnrolling(true)
    setEnrollMsg(null)
    try {
      const isPaid = path != null && (learningPathEffectivePrice(path) ?? 0) > 0
      if (isPaid) {
        const checkout = await checkoutLearningPath(slug, path?.id)
        if (checkout.checkout_url) {
          window.location.assign(checkout.checkout_url)
          return
        }
        if (checkout.code === PROGRAM_ENDED_ERROR_CODE) {
          setServerEnded(true)
          setEnrollMsg(checkout.message?.trim() || PROGRAM_ENDED_REGISTRATION_LABEL_AR)
          return
        }
        setEnrollMsg(checkout.message ?? 'تعذر فتح بوابة الدفع. حاول مجدداً.')
        return
      }

      const result = await enrollInLearningPath(slug, path?.id)
      if (result.enrolled) {
        setEnrollMsg('أنت مسجل بالفعل في هذا المسار.')
        setEnrollStatus({ enrolled: true, enrollment: null })
      } else if (result.success) {
        await refreshEnrollStatus()
      } else {
        setEnrollMsg(result.message ?? 'فشل التسجيل. حاول مجدداً.')
      }
    } catch (error) {
      const endedMessage = programEndedErrorMessage(error)
      if (endedMessage) {
        setServerEnded(true)
        setEnrollMsg(endedMessage)
        return
      }
      const message = axios.isAxiosError(error) && error.response?.data?.message
      setEnrollMsg(typeof message === 'string' ? message : 'تعذر إكمال التسجيل. حاول مجدداً.')
    } finally {
      setEnrolling(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper pt-20">
        <Loader2 className="h-10 w-10 animate-spin text-customBlue" />
      </div>
    )
  }

  if (!path) return null

  const enrolledHref = `/dashboard/student/learning-paths/${path.id}`
  const closedReason = programRegistrationClosedReason({ ended: pathEnded, registrationOpen: path.enrollment_open })
  const enrollDisabled = enrolling || closedReason != null

  /** «مشاركة»: the path's own address (`/learning-paths/{slug}`, never this tab's query), by the system share sheet or the clipboard. */
  async function handleShare() {
    if (!path) return
    const url = absolutePublicUrl(learningPathPublicPath(path))
    if (navigator.share) {
      try {
        await navigator.share({ title: path.title, url })
        return
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return // the visitor closed the share sheet
        /* refused: copy instead */
      }
    }
    if (await copyText(url)) toast.success(t('courseDetailsPage.linkCopied'))
    else toast.error(t('courseDetailsPage.linkCopyError'))
  }

  /**
   * The one real enroll action — head, sidebar, closing block and mobile bar all
   * render THIS (same handleEnroll, same disabled/enrolled states). Guests see the
   * action label, not a login demand: §1 forbids a mandatory account before payment,
   * and the handler opens in-context QuickJoin.
   */
  const renderEnrollAction = (
    idleLabel: string,
    closedLabel: string,
    className = '',
    guestLabel = idleLabel,
  ) =>
    enrollStatus.payment_under_review ?
      <div role="status" data-testid="path-payment-under-review" className={`rounded-xl border-2 border-dashed border-white/40 bg-white/10 px-5 py-3 text-center ${className}`}>
        <p className="text-sm font-black">{UNDER_REVIEW_LABEL}</p>
        <p className="mt-1 text-xs font-semibold leading-5 opacity-90">{UNDER_REVIEW_NOTICE}</p>
      </div>
    : enrollStatus.enrolled ?
      <Link
        to={enrolledHref}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-success px-6 py-3.5 text-center font-black text-white transition duration-200 hover:brightness-[1.06] ${className}`}
      >
        <CheckCircle className="h-4 w-4" aria-hidden />
        ادخل إلى مساري
      </Link>
    : <button
        type="button"
        onClick={() => void handleEnroll()}
        disabled={enrollDisabled}
        aria-disabled={enrollDisabled || undefined}
        data-testid={closedReason === 'ended' ? 'path-register-closed-ended' : undefined}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-customOrange px-6 py-3.5 text-center font-black text-white transition duration-200 hover:brightness-[1.03] disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      >
        {enrolling ?
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
        : closedReason === 'ended' ?
          PROGRAM_ENDED_REGISTRATION_LABEL_AR
        : closedReason != null ?
          closedLabel
        : !user ?
          guestLabel
        : idleLabel}
      </button>

  return (
    <LearningPathDetailView
      // an ended path never reads «تسجيل مفتوح» (its labels follow enrollment_open)
      path={pathEnded && path.enrollment_open ? { ...path, enrollment_open: false } : path}
      renderEnrollAction={renderEnrollAction}
      enrollMsg={enrollMsg}
      onShare={() => void handleShare()}
      showCommunities={enrollStatus.enrolled}
      seo={
          <PublicSeo
            title={path.title}
            description={path.short_description || path.full_description?.slice(0, 160) || `مسار تعليمي ${path.title}`}
            path={learningPathPublicPath(path)}
            image={path.featured_image}
            type="article"
          />
      }
    />
  )
}
