import { useState, useMemo, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import CoursesHero from './CoursesHero'
import FilterBar from './FilterBar'
import { useScheduleNow } from '@/hooks/useScheduleNow'
import { DEFAULT_PROGRAM_SORT, matchesProgramTiming, normalizeProgramTiming, resolveProgramSchedule, sortProgramsBySchedule } from '@/utils/programSchedule'
import CoursesGrid from './CoursesGrid'
import LearningPathsTeaserSection from './LearningPathsTeaserSection'
import WorkshopSpotlight from './WorkshopSpotlight'
import CoursesCTA from './CoursesCTA'
import { fetchCourses, fetchUpcomingWorkshops } from '@/services/coursesApi'
import type { CourseItem, CourseLevel, WorkshopItem } from '@/services/coursesApi'
import { fetchPublicLearningPaths, type LearningPath } from '@/api/learningPathsApi'
import { useFetch } from '@/hooks/useFetch'
import PublicSeo from '@/components/public/PublicSeo'

const EMPTY_COURSES: CourseItem[] = []
const EMPTY_PATHS: LearningPath[] = []
const EMPTY_WORKSHOPS: WorkshopItem[] = []

export default function CoursesPage() {
  const { t } = useTranslation()
  const { lang, dir } = useLanguage()
  const coursesQ = useFetch(() => fetchCourses({ excludeWorkshops: true }), [])
  const pathsQ = useFetch(() => fetchPublicLearningPaths({ per_page: 3 }), [])
  const workshopsQ = useFetch(() => fetchUpcomingWorkshops(), [])

  const courses = coursesQ.data?.data ?? EMPTY_COURSES
  const learningPaths = pathsQ.data?.data ?? EMPTY_PATHS
  const workshops = workshopsQ.data?.data ?? EMPTY_WORKSHOPS

  const coursesLoading = coursesQ.loading
  const pathsLoading = pathsQ.loading
  const workshopsLoading = workshopsQ.loading

  const loadError = coursesQ.error != null
  const nowMs = useScheduleNow()

  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState('all')
  const [activePrice, setActivePrice] = useState('all')
  const [activeDelivery, setActiveDelivery] = useState('all')
  const [activeLevel, setActiveLevel] = useState<string>('all')
  const [activeProgramType, setActiveProgramType] = useState('all')
  const [activeAvailability, setActiveAvailability] = useState('all')
  const [sortBy, setSortBy] = useState(DEFAULT_PROGRAM_SORT)

  const resetFilters = useCallback(() => {
    setSearchQuery('')
    setActiveCategory('all')
    setActivePrice('all')
    setActiveDelivery('all')
    setActiveLevel('all')
    setActiveProgramType('all')
    setActiveAvailability('all')
    setSortBy(DEFAULT_PROGRAM_SORT)
  }, [])

  const categoryOptions = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of courses) {
      if (!m.has(c.category_key)) m.set(c.category_key, c.category_label)
    }
    return [{ value: 'all', label: t('coursesPage.allCategories') }, ...Array.from(m, ([value, label]) => ({ value, label }))]
  }, [courses, t])

  const deliveryOptions = useMemo(() => {
    const labels = new Map<string, string>()
    for (const c of courses) {
      const label =
        c.delivery_key === 'online'
          ? t('coursesPage.deliveryOnline')
          : c.delivery_key === 'offline'
            ? t('coursesPage.deliveryOffline')
            : c.delivery_key === 'hybrid'
              ? t('coursesPage.deliveryHybrid')
              : c.delivery_label_ar
      labels.set(c.delivery_key, label)
    }
    const opts = [{ value: 'all', label: t('coursesPage.allDeliveries') }]
    for (const [k, v] of labels) {
      opts.push({ value: k, label: v })
    }
    return opts
  }, [courses, t])

  const levelOptions = useMemo(() => {
    const present = new Set(courses.map((c) => c.level))
    const labels: Record<CourseLevel, string> = {
      beginner: t('coursesPage.levelBeginner'),
      intermediate: t('coursesPage.levelIntermediate'),
      advanced: t('coursesPage.levelAdvanced'),
    }
    const opts = [{ value: 'all', label: t('coursesPage.allLevels') }]
    ;(['beginner', 'intermediate', 'advanced'] as const).forEach((lv) => {
      if (present.has(lv)) opts.push({ value: lv, label: labels[lv] })
    })
    return opts
  }, [courses, t])

  const programTypeOptions = useMemo(() => {
    const hasW = courses.some((c) => c.catalog_type === 'workshop')
    const hasC = courses.some((c) => c.catalog_type === 'course')
    const opts = [{ value: 'all', label: t('coursesPage.allTypes') }]
    if (hasC) opts.push({ value: 'course', label: t('coursesPage.typeCourse') })
    if (hasW) opts.push({ value: 'workshop', label: t('coursesPage.typeWorkshop') })
    return opts
  }, [courses, t])

  const liveStats = useMemo(() => {
    const totalRegs = courses.reduce((s, c) => s + c.registrations_count, 0)
    const instructors = new Set(courses.map((c) => c.trainer.name)).size
    return {
      totalCourses: courses.length,
      totalRegistrations: totalRegs,
      instructors,
      learningPathsCount: pathsQ.data?.meta.total ?? learningPaths.length,
    }
  }, [courses, learningPaths.length, pathsQ.data?.meta.total])

  const filteredCourses = useMemo(() => {
    let result = [...courses]

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase()
      result = result.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.trainer.name.toLowerCase().includes(q) ||
          (c.language && c.language.toLowerCase().includes(q)) ||
          (c.track_name && c.track_name.toLowerCase().includes(q)) ||
          (c.department_name && c.department_name.toLowerCase().includes(q)),
      )
    }

    if (activeCategory !== 'all') {
      result = result.filter((c) => c.category_key === activeCategory)
    }

    switch (activePrice) {
      case 'free':
        result = result.filter((c) => c.is_free)
        break
      case 'paid':
        result = result.filter((c) => !c.is_free)
        break
    }

    if (activeDelivery !== 'all') {
      result = result.filter((c) => c.delivery_key === activeDelivery)
    }

    if (activeLevel !== 'all') {
      result = result.filter((c) => c.level === activeLevel)
    }

    if (activeProgramType !== 'all') {
      result = result.filter((c) => c.catalog_type === activeProgramType)
    }

    // one status for the filter, the order and every card (programSchedule, on this page's clock)
    const ended = new Set(result.filter((c) => resolveProgramSchedule(c, nowMs).status === 'ended').map((c) => c.id))
    const timing = normalizeProgramTiming(activeAvailability)
    if (timing !== 'all') result = result.filter((c) => matchesProgramTiming(resolveProgramSchedule(c, nowMs), timing))

    // Explicit sorts keep the ended ones last; the default «حسب الموعد» is the shared schedule order on the WHOLE list.
    const endedLast = (a: CourseItem, b: CourseItem) => Number(ended.has(a.id)) - Number(ended.has(b.id))
    switch (sortBy) {
      case 'popular':
        result.sort((a, b) => endedLast(a, b) || b.registrations_count - a.registrations_count)
        break
      case 'newest':
        result.sort((a, b) => endedLast(a, b) || b.id - a.id)
        break
      case 'price_low':
        result.sort((a, b) => endedLast(a, b) || a.price - b.price)
        break
      case 'price_high':
        result.sort((a, b) => endedLast(a, b) || b.price - a.price)
        break
      case 'duration':
        result.sort((a, b) => endedLast(a, b) || a.duration_weeks - b.duration_weeks)
        break
      case 'soonest':
        result = sortProgramsBySchedule(result, nowMs, 'upcoming')
        break
      case 'name_az':
        result.sort((a, b) => endedLast(a, b) || a.title.localeCompare(b.title, lang))
        break
      default:
        result = sortProgramsBySchedule(result, nowMs, timing === 'upcoming' ? 'upcoming' : 'all')
    }

    return result
  }, [
    courses,
    searchQuery,
    activeCategory,
    activePrice,
    activeDelivery,
    activeLevel,
    activeProgramType,
    activeAvailability,
    sortBy,
    lang,
    nowMs,
  ])

  return (
    <main dir={dir} className="overflow-x-hidden">
      <PublicSeo
        title={t('coursesPage.seoTitle')}
        description={t('coursesPage.seoDesc')}
        path="/courses"
      />
      <CoursesHero
        onSearch={setSearchQuery}
        searchValue={searchQuery}
        activeCategory={activeCategory}
        onCategoryChange={setActiveCategory}
        categoryOptions={categoryOptions}
        stats={liveStats}
      />

      <FilterBar
        activePrice={activePrice}
        onPriceChange={setActivePrice}
        activeDelivery={activeDelivery}
        onDeliveryChange={setActiveDelivery}
        deliveryOptions={deliveryOptions}
        activeLevel={activeLevel}
        onLevelChange={setActiveLevel}
        levelOptions={levelOptions}
        activeProgramType={activeProgramType}
        onProgramTypeChange={setActiveProgramType}
        programTypeOptions={programTypeOptions}
        activeAvailability={activeAvailability}
        onAvailabilityChange={setActiveAvailability}
        sortBy={sortBy}
        onSortChange={setSortBy}
        resultCount={filteredCourses.length}
        totalCount={courses.length}
        apiEmpty={!coursesLoading && courses.length === 0}
        loadError={loadError}
        onResetAll={resetFilters}
      />

      <CoursesGrid
        courses={filteredCourses}
        totalFromApi={courses.length}
        loading={coursesLoading}
        onResetFilters={resetFilters}
        nowMs={nowMs}
      />

      {/* Section seams fading hairlines, not boxed containers (Design Language 2.0). */}
      <div className="emc-hairline mx-auto max-w-7xl" aria-hidden />

      {/* Paths teaser deliberately AFTER the grid courses are the hero product. */}
      <LearningPathsTeaserSection paths={learningPaths} loading={pathsLoading} />

      <div className="emc-hairline mx-auto max-w-7xl" aria-hidden />

      <WorkshopSpotlight workshops={workshops} loading={workshopsLoading} />

      {/* CoursesPricingSection / CoursesRegistrationSection stay out of the flow (redundant static copy; files kept for reversibility). */}
      <CoursesCTA />
    </main>
  )
}
