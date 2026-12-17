import { Link } from 'react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Course } from '@/types'
import { cn } from '@/lib/utils'
import { resolveCourseCardImageUrl, resolveCourseCoverImageUrl } from '@/utils/publicCourseDisplay'
import CoverImage from '@/components/ui/CoverImage'
import { formatPrice } from '@/utils/course'
import { programPublicPath } from '@/utils/programLinks'

type Props = {
  courses: Course[]
  currentSlug: string
}

export default function CourseDetailRelatedCarousel({ courses, currentSlug }: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(false)

  const related = useMemo(
    () => courses.filter((c) => c.slug && c.slug !== currentSlug).slice(0, 3),
    [courses, currentSlug],
  )

  const updateArrows = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return
    setCanPrev(el.scrollLeft > 4)
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }, [])

  useEffect(() => {
    if (related.length === 0) return
    updateArrows()
    const el = scrollerRef.current
    if (!el) return
    el.addEventListener('scroll', updateArrows, { passive: true })
    return () => el.removeEventListener('scroll', updateArrows)
  }, [related.length, updateArrows])

  if (related.length === 0) return null

  function scrollBy(dx: number) {
    scrollerRef.current?.scrollBy({ left: dx, behavior: 'smooth' })
  }

  return (
    <section className="mt-4" aria-label="دورات ذات صلة">
      <div className="mb-3.5 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-display text-base font-black tracking-tight text-deepBlue">
          <span className="h-4 w-1 rounded-full bg-customOrange" aria-hidden />
          دورات ذات صلة
        </h2>
        <div className="flex gap-1">
          <button
            type="button"
            disabled={!canPrev}
            onClick={() => scrollBy(-280)}
            className="rounded-xl border border-line bg-white/90 p-2 text-deepBlue transition duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] hover:border-customBlue/30 hover:text-customBlue disabled:opacity-30"
            aria-label="السابق"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canNext}
            onClick={() => scrollBy(280)}
            className="rounded-xl border border-line bg-white/90 p-2 text-deepBlue transition duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] hover:border-customBlue/30 hover:text-customBlue disabled:opacity-30"
            aria-label="التالي"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div ref={scrollerRef} className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
        {related.map((course) => {
          const isFree = course.type === 'free'
          return (
            <Link
              key={course.id}
              to={programPublicPath(course)}
              className="group w-[min(100%,280px)] shrink-0 overflow-hidden rounded-[1.5rem] border border-line bg-white backdrop-blur-sm transition duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] hover:-translate-y-0.5 hover:border-customBlue/30"
            >
              <CoverImage
                src={resolveCourseCoverImageUrl(course)}
                cardSrc={resolveCourseCardImageUrl(course)}
                alt=""
                imgClassName="transition duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover:scale-105"
              />
              <div className="p-3 text-right">
                {/* price under the cover, never on it */}
                <span className={cn(
                  'mb-1.5 inline-block rounded-full border border-line bg-white px-2.5 py-0.5 font-latin text-[10px] font-black tabular-nums',
                  isFree ? 'text-customBlue' : 'text-accent-700',
                )}>
                  {isFree ? 'مجانية' : formatPrice(course.price)}
                </span>
                <p className="line-clamp-2 text-sm font-black text-deepBlue transition-colors group-hover:text-customBlue">
                  {course.title}
                </p>
                {course.short_description ?
                  <p className="mt-1 line-clamp-2 text-[11px] font-medium text-muted-500">
                    {course.short_description}
                  </p>
                : null}
              </div>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
