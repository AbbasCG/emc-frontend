import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import HomeCinematicHero from '../components/home/HomeCinematicHero'
import UpcomingWorkshopsSection from '../components/home/UpcomingWorkshopsSection'
import { getUpcomingWorkshops, isFreeProgram } from '@/utils/homePrograms'
import HomePathFinder from '../components/home/HomePathFinder'
import HomeLearningTracks from '../components/home/HomeLearningTracks'
import HomeLearningJourney from '../components/home/HomeLearningJourney'
import HomeFaqSection from '../components/home/HomeFaqSection'
import HomeGrandCTA from '../components/home/HomeGrandCTA'
import PublicSeo from '@/components/public/PublicSeo'
import { OrganizationJsonLd } from '@/components/public/JsonLd'
import type { Course } from '../types'
import { extractCoursesList, fetchCoursesFromApi } from '../api/coursesApi.public'
import { fetchPublicLearningPaths, type LearningPath } from '@/api/learningPathsApi'
import apiClient from '@/api/axios'
import { useScheduleNow } from '@/hooks/useScheduleNow'
import { sectionOfProgram } from '@/utils/programLinks'

const FeaturedCoursesSection = lazy(() => import('../components/home/FeaturedCoursesSection'))
const HomeThemesBento = lazy(() => import('../components/home/HomeThemesBento'))
const HomeEcosystemBento = lazy(() => import('../components/home/HomeEcosystemBento'))

function SectionFallback() {
  return (
    <section className="bg-white px-4 py-16 sm:px-6 lg:px-10" aria-hidden>
      <div className="mx-auto max-w-[1540px]">
        <div className="mb-10 h-8 w-48 animate-pulse rounded-lg bg-brand-100" />
        <div>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex animate-pulse items-center gap-5 border-b border-line py-6">
              <div className="emc-page-clip-sm aspect-[16/10] w-24 shrink-0 bg-brand-50 sm:w-36" />
              <div className="flex-1 space-y-3">
                <div className="h-4 w-3/5 rounded bg-brand-100/80" />
                <div className="h-3 w-2/5 rounded bg-brand-50" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

/**
 * The homepage proposal reads its public catalogue once, here, and passes the
 * same rows to every section. Language is deliberately not an effect
 * dependency: switching ar/en/nl only re-renders labels and formatted dates
 * from data already in memory, so it cannot trigger another API request.
 */
export default function Home() {
  const [programs, setPrograms] = useState<Course[]>([])
  const [learningPaths, setLearningPaths] = useState<LearningPath[]>([])
  const [loading, setLoading] = useState(true)
  const nowMs = useScheduleNow()

  useEffect(() => {
    let active = true

    Promise.allSettled([
      fetchCoursesFromApi(),
      apiClient
        .get('/workshops', { params: { per_page: 50, timing: 'upcoming' }, skipErrorToast: true })
        .then((res) => extractCoursesList(res.data)),
      fetchPublicLearningPaths({ per_page: 50 }),
    ])
      .then(([coursesResult, workshopsResult, pathsResult]) => {
        if (!active) return

        const workshops = workshopsResult.status === 'fulfilled' ? workshopsResult.value : []
        const courses = coursesResult.status === 'fulfilled' ? coursesResult.value : []
        const byAddress = new Map<string, Course>()

        // Workshop rows first: they carry the workshop schedule/section data
        // when the same program also appears in the general courses list.
        for (const program of [...workshops, ...courses]) {
          if (!program?.title) continue
          const key = program.slug
            ? `${sectionOfProgram(program)}:${program.slug}`
            : `id:${program.id}`
          if (!byAddress.has(key)) byAddress.set(key, program)
        }

        setPrograms(Array.from(byAddress.values()))
        setLearningPaths(pathsResult.status === 'fulfilled' ? pathsResult.value.data : [])
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const upcomingWorkshops = useMemo(
    () => getUpcomingWorkshops(programs, nowMs),
    [programs, nowMs],
  )
  const nearestWorkshop = upcomingWorkshops[0] ?? null
  const nearestFreeWorkshop = upcomingWorkshops.find(isFreeProgram) ?? null
  const ctaWorkshop = nearestFreeWorkshop ?? nearestWorkshop

  return (
    <main className="bg-white">
      <PublicSeo
        title="مركز ماستر التعليمي EMC | Educational Mastar Central"
        rawTitle
        path="/"
      />
      <OrganizationJsonLd />

      {/* 1. Simplified hero + nearest real upcoming workshop */}
      <HomeCinematicHero
        workshop={nearestWorkshop}
        freeWorkshop={nearestFreeWorkshop}
        loading={loading}
        nowMs={nowMs}
      />

      {/* 2. Three upcoming workshops, never ended ones */}
      <UpcomingWorkshopsSection
        workshops={upcomingWorkshops.slice(0, 3)}
        loading={loading}
        nowMs={nowMs}
      />

      {/* 3. Three-question Path Finder with one specific recommendation */}
      <HomePathFinder programs={programs} learningPaths={learningPaths} loading={loading} nowMs={nowMs} />

      {/* 4. Six selected, non-ended programs with filters */}
      <Suspense fallback={<SectionFallback />}>
        <FeaturedCoursesSection programs={programs} learningPaths={learningPaths} loading={loading} nowMs={nowMs} />
      </Suspense>

      {/* 5. Learning journey: workshop → course → track → certificate */}
      <HomeLearningJourney />

      {/* 6. Three main tracks + all-tracks action */}
      <HomeLearningTracks learningPaths={learningPaths} loading={loading} nowMs={nowMs} />

      {/* 7. The 12 knowledge themes, compressed */}
      <Suspense fallback={<SectionFallback />}>
        <HomeThemesBento />
      </Suspense>

      {/* 8. LMS / platform and Why EMC as one merged section */}
      <Suspense fallback={<SectionFallback />}>
        <HomeEcosystemBento />
      </Suspense>

      {/* 9. FAQ. Partners and success stories are intentionally absent. */}
      <HomeFaqSection />

      {/* 10. Final CTA tied to one specific upcoming workshop when available */}
      <HomeGrandCTA workshop={ctaWorkshop} loading={loading} nowMs={nowMs} />
    </main>
  )
}
