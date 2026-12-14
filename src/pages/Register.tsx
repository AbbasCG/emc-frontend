import { useEffect, useState } from 'react'
import axios from 'axios'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { motion } from 'framer-motion'
import { BookOpen, UserPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { useLanguage } from '@/i18n/useLanguage'
import api from '../api/axios'
import { unwrapPublicCoursePayload } from '@/utils/publicCourseNormalize'
import { resolveItemType } from '@/utils/publicCourseDisplay'
import StateMessage from '../components/StateMessage'
import PageHeader from '../components/PageHeader'
import PublicSeo from '@/components/public/PublicSeo'
import EnrollmentForm from '@/components/enrollment/EnrollmentForm'
import type { Course } from '../types'
import { formatPrice } from '../utils/course'
import Signup from './Signup'
import { safeEnrollmentRedirect } from '@/utils/enrollmentRedirect'
import { useAuth } from '@/contexts/AuthContext'
import {
  buildPublicLoginHref,
} from '@/utils/publicEnrollAuth'
import { programPublicPath } from '@/utils/programLinks'

export default function Register() {
  const { t } = useTranslation()
  const { dir } = useLanguage()
  const { slug } = useParams()
  const navigate = useNavigate()
  const { isAuthenticated, isLoading: authLoading } = useAuth()
  const [searchParams] = useSearchParams()
  const accountRedirect = safeEnrollmentRedirect(searchParams.get('redirect'))

  const [course, setCourse] = useState<Course | null>(null)
  const [courses, setCourses] = useState<Course[]>([])
  const [selectedCourseId, setSelectedCourseId] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [apiError, setApiError] = useState('')

  useEffect(() => {
    // Never gate before auth hydration finishes — an authenticated student reloading
    // this page would otherwise be thrown to /login by the not-yet-restored session.
    if (authLoading) return
    if (!slug) {
      // No course in the URL: a guest must never see the 6-field form (everything
      // typed is lost at submit). The account-redirect flow renders <Signup /> itself.
      if (!isAuthenticated && !accountRedirect) {
        navigate(buildPublicLoginHref('/courses'), { replace: true })
      }
      return
    }
    if (!isAuthenticated) {
      // back to the program's own address after sign-in (/workshops or /courses): wait for the program to load to know which
      if (isLoading) return
      navigate(buildPublicLoginHref(programPublicPath(course ?? { slug })), { replace: true })
      return
    }
  }, [authLoading, slug, isAuthenticated, navigate, accountRedirect, isLoading, course])

  useEffect(() => {
    if (accountRedirect && !slug) return

    const controller = new AbortController()

    async function fetchData() {
      try {
        setIsLoading(true)
        setApiError('')

        if (slug) {
          const response = await api.get<Course | { data?: Course }>(`/courses/${encodeURIComponent(slug)}`, {
            signal: controller.signal,
            skipErrorToast: true,
          })
          const item =
            unwrapPublicCoursePayload(response.data) ??
            (typeof response.data === 'object' && response.data !== null && 'slug' in response.data ?
              (response.data as Course)
            : null)
          setCourse(item?.slug ? item : null)
          return
        }

        const response = await api.get<Course[] | { data?: Course[] }>('/courses', {
          signal: controller.signal,
        })
        const list = Array.isArray(response.data) ? response.data
          : Array.isArray(response.data?.data) ? response.data.data
          : []
        setCourses(Array.isArray(list) ? list : [])
      } catch (err) {
        if (axios.isCancel(err)) return
        setApiError(t('registerPage.loadError'))
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    fetchData()
    return () => controller.abort()
  }, [slug, accountRedirect, t])

  if (accountRedirect && !slug) {
    return <Signup />
  }

  const isPaid = course?.type === 'paid'
  const itemType = course ? resolveItemType(course) : 'course'

  // authLoading keeps the skeleton up until the gate effect above has had a chance
  // to run — a guest never sees a flash of the form before the login redirect.
  // a guest with a program in the URL is on the way to sign in: keep the skeleton (no flash of the form)
  if (isLoading || authLoading || (slug && !isAuthenticated && !accountRedirect)) {
    return (
      <main dir={dir} className="bg-paper px-4 pb-20 pt-32 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl rounded-3xl bg-white p-8 shadow-emc ring-1 ring-line">
          <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
          <div className="mt-8 grid gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        </div>
      </main>
    )
  }

  if (slug && !course && apiError) {
    return (
      <main dir={dir} className="bg-paper px-4 pb-20 pt-32 sm:px-6 lg:px-8">
        <StateMessage type="error" title={t('registerPage.errorTitle')} message={apiError} />
      </main>
    )
  }

  return (
    <main dir={dir} className="bg-paper pt-20">
      <PublicSeo
        title={t('registerPage.seoTitle')}
        description={t('registerPage.seoDesc')}
        path="/register"
      />
      <PageHeader
        title={t('registerPage.headerTitle')}
        breadcrumbs={[
          { label: t('registerPage.breadcrumbHome'), href: '/' },
          { label: course?.title || t('registerPage.headerTitle') },
        ]}
      />

      <section className="px-4 py-24 sm:px-6 lg:px-8">
        <motion.div
          className="mx-auto max-w-4xl rounded-3xl bg-white p-7 text-start shadow-emc-lg ring-1 ring-line sm:p-10"
          initial={{ opacity: 0, y: 32 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55 }}
        >
          {/* Header */}
          <div className="flex flex-col justify-between gap-6 border-b border-line pb-7 lg:flex-row lg:items-center">
            <div>
              <span className="mb-4 inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-black text-customBlue ring-1 ring-brand-100">
                <UserPlus size={17} />
                {t('registerPage.badgeForm')}
              </span>
              <h1 className="emc-title-arc font-display text-3xl font-black tracking-tight text-deepBlue sm:text-4xl">
                {course?.title || t('registerPage.defaultCourseHeading')}
              </h1>
              {course?.short_description && (
                <p className="mt-5 max-w-2xl leading-8 text-foreground/70">{course.short_description}</p>
              )}
            </div>

            {course && (
              <div className="rounded-2xl bg-paper2 px-6 py-4 ring-1 ring-line">
                <span className="block text-xs font-black text-muted-500">{t('registerPage.priceLabel')}</span>
                <strong className={`mt-1 block font-latin text-2xl font-black tabular-nums ${isPaid ? 'text-accent-700' : 'text-customBlue'}`} dir="ltr">
                  {isPaid ? formatPrice(course.price) : t('registerPage.freeLabel')}
                </strong>
              </div>
            )}
          </div>

          {/* Course picker when no slug */}
          {!slug && (
            <div className="mt-9 grid gap-2.5 text-sm font-black text-deepBlue">
              {t('registerPage.selectCourseLabel')}
              <span className="relative block">
                <BookOpen size={20} className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-muted-400" />
                <select
                  value={selectedCourseId}
                  onChange={(e) => {
                    setSelectedCourseId(e.target.value)
                    setCourse(courses.find((c) => String(c.id) === e.target.value) ?? null)
                  }}
                  className="h-14 w-full rounded-xl border border-line bg-paper2 ps-12 pe-4 text-start font-semibold text-deepBlue outline-none transition focus:border-customBlue focus:bg-white focus:ring-4 focus:ring-brand-100"
                >
                  <option value="">{t('registerPage.selectCourseLabel')}</option>
                  {courses.map((c) => (
                    <option key={c.id} value={String(c.id)}>{c.title}</option>
                  ))}
                </select>
              </span>
            </div>
          )}

          {/* Locked course display when slug is present */}
          {slug && course && (
            <div className="mt-9 grid gap-2.5 text-sm font-black text-deepBlue">
              {itemType === 'workshop' ? t('registerPage.selectedWorkshopLabel') : itemType === 'program' ? t('registerPage.selectedProgramLabel') : t('registerPage.selectedCourseLabel')}
              <span className="relative block">
                <BookOpen size={20} className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-muted-400" />
                <input
                  value={course.title}
                  disabled
                  className="h-14 w-full rounded-xl border border-line bg-paper2 ps-12 pe-4 text-start font-semibold text-deepBlue outline-none"
                />
              </span>
            </div>
          )}

          {/* Form only when a course is selected */}
          {course ? (
            <div className="mt-9">
              <EnrollmentForm
                course={course}
                itemType={itemType}
                onSuccess={() => navigate(programPublicPath(course, { query: 'enrolled=1' }), { replace: true })}
              />
            </div>
          ) : !slug ? (
            <p className="mt-9 text-sm font-bold text-muted-500">اختر الدورة أعلاه لعرض {t('registerPage.badgeForm')}.</p>
          ) : null}

          <div className="mt-7">
            <Link
              to="/courses"
              className="inline-flex items-center gap-2 text-sm font-extrabold text-customBlue transition hover:text-accent-700"
            >
              <ArrowLeftIcon size={17} />
              {t('registerPage.backToCourses')}
            </Link>
          </div>
        </motion.div>
      </section>
    </main>
  )
}
