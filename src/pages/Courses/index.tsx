
import { useState, useMemo, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import CoursesHero from './CoursesHero'
import FilterBar from './FilterBar'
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
  const { t, i18n } = useTranslation()

  const translate = useCallback(
    (key: string) => t(key, { lng: i18n.language }),
    [t, i18n.language],
  )

  const coursesQ = useFetch(() => fetchCourses(), [])
  const pathsQ = useFetch(() => fetchPublicLearningPaths({ per_page: 3 }), [])
  const workshopsQ = useFetch(() => fetchUpcomingWorkshops(), [])

  const courses = coursesQ.data?.data ?? EMPTY_COURSES
  const learningPaths = pathsQ.data?.data ?? EMPTY_PATHS
  const workshops = workshopsQ.data?.data ?? EMPTY_WORKSHOPS

  const coursesLoading = coursesQ.loading
  const pathsLoading = pathsQ.loading
  const workshopsLoading = workshopsQ.loading

  const loadError = coursesQ.error != null

  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState('all')
  const [activePrice, setActivePrice] = useState('all')
  const [activeDelivery, setActiveDelivery] = useState('all')
  const [activeLevel, setActiveLevel] = useState<string>('all')
  const [activeProgramType, setActiveProgramType] = useState('all')
  const [activeAvailability, setActiveAvailability] = useState('all')
  const [sortBy, setSortBy] = useState('popular')

  const resetFilters = useCallback(() => {
    setSearchQuery('')
    setActiveCategory('all')
    setActivePrice('all')
    setActiveDelivery('all')
    setActiveLevel('all')
    setActiveProgramType('all')
    setActiveAvailability('all')
    setSortBy('popular')
  }, [])

  const categoryOptions = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of courses) {
      if (!m.has(c.category_key)) m.set(c.category_key, c.category_label)
    }
    return [
      { value: 'all', label: translate('courses.filters.all') },
      ...Array.from(m, ([value, label]) => ({ value, label })),
    ]
  }, [courses, translate])

  const deliveryOptions = useMemo(() => {
    const labels = new Map<string, string>()
    for (const c of courses) {
      const label =
        c.delivery_key === 'online'
          ? translate('courses.filters.online')
          : c.delivery_key === 'offline'
            ? translate('courses.filters.offline')
            : c.delivery_key === 'hybrid'
              ? translate('courses.filters.hybrid')
              : c.delivery_label_ar

      labels.set(c.delivery_key, label)
    }

    const opts = [
      { value: 'all', label: translate('courses.filters.allPatterns') },
    ]

    for (const [k, v] of labels) {
      opts.push({ value: k, label: v })
    }

    return opts
  }, [courses, translate])

  const levelOptions = useMemo(() => {
    const present = new Set(courses.map((c) => c.level))

    const labels: Record<CourseLevel, string> = {
      beginner: translate('courses.filters.beginner'),
      intermediate: translate('courses.filters.intermediate'),
      advanced: translate('courses.filters.advanced'),
    }

    const opts = [
      { value: 'all', label: translate('courses.filters.allLevels') },
    ]

    ;(['beginner', 'intermediate', 'advanced'] as const).forEach((lv) => {
      if (present.has(lv)) opts.push({ value: lv, label: labels[lv] })
    })

    return opts
  }, [courses, translate])

  const programTypeOptions = useMemo(() => {
    const hasW = courses.some((c) => c.catalog_type === 'workshop')
    const hasC = courses.some((c) => c.catalog_type === 'course')

    const opts = [
      { value: 'all', label: translate('courses.filters.allTypes') },
    ]

    if (hasC) {
      opts.push({
        value: 'course',
        label: translate('courses.filters.course'),
      })
    }

    if (hasW) {
      opts.push({
        value: 'workshop',
        label: translate('courses.filters.workshop'),
      })
    }

    return opts
  }, [courses, translate])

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

    if (activeAvailability === 'ended') {
      result = result.filter((c) => c.is_ended)
    } else if (activeAvailability === 'active') {
      result = result.filter((c) => !c.is_ended)
    }

    switch (sortBy) {
      case 'popular':
        result.sort((a, b) => {
          if (a.is_ended !== b.is_ended) return a.is_ended ? 1 : -1
          return b.registrations_count - a.registrations_count
        })
        break
      case 'newest':
        result.sort((a, b) => b.id - a.id)
        break
      case 'price_low':
        result.sort((a, b) => a.price - b.price)
        break
      case 'price_high':
        result.sort((a, b) => b.price - a.price)
        break
      case 'duration':
        result.sort((a, b) => a.duration_weeks - b.duration_weeks)
        break
      case 'soonest': {
        const ts = (x: CourseItem) =>
          x.start_date ? new Date(x.start_date).getTime() : Number.POSITIVE_INFINITY
        result.sort((a, b) => ts(a) - ts(b))
        break
      }
      case 'name_az':
        result.sort((a, b) => a.title.localeCompare(b.title, 'ar'))
        break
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
  ])

  return (
    <main className="overflow-x-hidden">
      <PublicSeo
        title="كتالوج الدورات"
        description="تصفّح دورات EMC المتاحة فلترة، بحث، وورش عمل من الكتالوج الحقيقي."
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
