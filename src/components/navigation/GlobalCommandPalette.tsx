import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { useNavigate } from 'react-router'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Search,
  X,
  BookOpen,
  Compass,
  FileText,
  Loader2,
  Sparkles,
  Zap,
} from 'lucide-react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import ArrowLeftIcon from '@/components/ui/ArrowLeftIcon'
import { fetchCoursesFromApi } from '@/api/coursesApi.public'
import { searchArticles, SEARCH_MIN_LENGTH } from '@/api/aiSearchApi'
import type { Course } from '@/types'
import type { AiSearchResult } from '@/types/ai'
import { THEMES_BENTO_DATA } from '@/data/themesBentoData'
import { useLanguage } from '@/i18n/useLanguage'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useAuth } from '@/contexts/AuthContext'
import { programPublicPath } from '@/utils/programLinks'

interface PaletteItem {
  id: string
  title: string
  subtitle: string
  category: 'courses' | 'themes' | 'pages' | 'actions' | 'articles'
  href: string
  isExternal?: boolean
  badge?: string
}

const STATIC_PAGE_DEFS = [
  { id: 'page-courses', key: 'courses', category: 'pages' as const, href: '/courses' },
  { id: 'page-tracks', key: 'tracks', category: 'pages' as const, href: '/tracks' },
  { id: 'page-path-finder', key: 'pathFinder', category: 'actions' as const, href: '/#path-finder' },
  { id: 'page-dashboard', key: 'dashboard', category: 'pages' as const, href: '/dashboard' },
  { id: 'page-trainer-apply', key: 'trainerApply', category: 'actions' as const, href: '/trainer-apply' },
  { id: 'page-fellowship', key: 'fellowship', category: 'pages' as const, href: '/fellowship' },
  { id: 'page-partnerships', key: 'partnerships', category: 'pages' as const, href: '/partnerships' },
  { id: 'page-contact', key: 'contact', category: 'pages' as const, href: '/contact' },
] as const

interface Props {
  open?: boolean
  onClose?: () => void
  onOpen?: () => void
}

export default function GlobalCommandPalette({ open: controlledOpen, onClose: controlledClose }: Props = {}) {
  const { t } = useTranslation()
  const { dir } = useLanguage()
  const [internalOpen, setInternalOpen] = useState(false)
  const isControlled = controlledOpen !== undefined
  const isOpen = isControlled ? controlledOpen : internalOpen

  const setIsOpen = useCallback(
    (val: boolean | ((prev: boolean) => boolean)) => {
      const next = typeof val === 'function' ? val(isOpen) : val
      if (!isControlled) {
        setInternalOpen(next)
      }
      if (!next && controlledClose) {
        controlledClose()
      }
    },
    [isOpen, isControlled, controlledClose],
  )

  const [query, setQuery] = useState('')
  const [courses, setCourses] = useState<Course[]>([])
  const [selectedIndex, setSelectedIndex] = useState(0)

  // Knowledge articles come from the server, which decides what this account may find. `for` names the search the rows answer.
  const signedIn = Boolean(useAuth().user)
  const [articles, setArticles] = useState<{ for: string; rows: AiSearchResult[] }>({ for: '', rows: [] })
  const term = query.trim()
  const settledTerm = useDebouncedValue(term, 500)
  const searchingArticles = isOpen && term.length >= SEARCH_MIN_LENGTH && articles.for !== term

  const [wasOpen, setWasOpen] = useState(isOpen)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    if (isOpen) {
      setQuery('')
      setSelectedIndex(0)
      setArticles({ for: '', rows: [] }) // the account may have changed since
    }
  }

  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const resultsContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    fetchCoursesFromApi()
      .then((data) => {
        if (active) setCourses(data)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!isOpen || settledTerm !== term || settledTerm.length < SEARCH_MIN_LENGTH) return
    let active = true
    void searchArticles(settledTerm, signedIn).then((rows) => {
      if (active) setArticles({ for: settledTerm, rows })
    })
    return () => {
      active = false
    }
  }, [isOpen, settledTerm, term, signedIn])

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setIsOpen((prev) => !prev)
      }
      if (e.key === 'Escape' && isOpen) {
        e.preventDefault()
        setIsOpen(false)
      }
    }

    function handleCustomOpen() {
      setIsOpen(true)
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('open-command-palette', handleCustomOpen)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('open-command-palette', handleCustomOpen)
    }
  }, [isOpen, setIsOpen])

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
      setTimeout(() => inputRef.current?.focus(), 50)
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen])

  const allItems = useMemo<PaletteItem[]>(() => {
    const courseItems: PaletteItem[] = courses.map((c) => ({
      id: `course-${c.id}`,
      title: c.title,
      subtitle: c.target_audience || c.description || t('commandPalette.courseFallbackSubtitle'),
      category: 'courses',
      href: programPublicPath(c),
      badge: c.training_hours
        ? t('commandPalette.courseHoursBadge', { hours: c.training_hours })
        : t('commandPalette.courseBadge'),
    }))

    const themeItems: PaletteItem[] = THEMES_BENTO_DATA.map((th) => ({
      id: `theme-${th.id}`,
      title: t(`home.themesBento.items.${th.id}.title`, th.title),
      subtitle: t(`home.themesBento.items.${th.id}.desc`, th.desc),
      category: 'themes',
      href: th.link,
      badge: t('commandPalette.themeBadge', { num: th.num }),
    }))

    const staticItems: PaletteItem[] = STATIC_PAGE_DEFS.map((item) => ({
      id: item.id,
      title: t(`commandPalette.static.${item.key}.title`),
      subtitle: t(`commandPalette.static.${item.key}.subtitle`),
      category: item.category,
      href: item.href,
      badge: t(`commandPalette.static.${item.key}.badge`),
    }))

    return [...courseItems, ...themeItems, ...staticItems]
  }, [courses, t])

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) {
      return allItems.slice(0, 10)
    }

    const articleItems: PaletteItem[] = (articles.for === query.trim() ? articles.rows : []).map((a) => ({
      id: `article-${a.id}`,
      title: a.title,
      subtitle: a.subtitle ?? '',
      category: 'articles',
      href: a.href,
      badge: t('commandPalette.articleBadge'),
    }))

    const localItems = allItems
      .filter((item) => {
        const titleMatch = item.title.toLowerCase().includes(q)
        const subMatch = item.subtitle.toLowerCase().includes(q)
        const badgeMatch = item.badge?.toLowerCase().includes(q)
        return titleMatch || subMatch || badgeMatch
      })
      .slice(0, 16)

    return [...localItems, ...articleItems]
  }, [allItems, articles, query, t])

  const handleItemSelect = useCallback(
    (item: PaletteItem) => {
      setIsOpen(false)
      if (item.isExternal) {
        window.open(item.href, '_blank', 'noreferrer')
      } else {
        navigate(item.href)
      }
    },
    [navigate, setIsOpen],
  )

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1 < filteredItems.length ? prev + 1 : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev - 1 >= 0 ? prev - 1 : filteredItems.length - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (filteredItems[selectedIndex]) {
        handleItemSelect(filteredItems[selectedIndex])
      }
    }
  }

  useEffect(() => {
    const el = resultsContainerRef.current?.querySelector(`[data-index="${selectedIndex}"]`)
    if (el) {
      el.scrollIntoView({ block: 'nearest' })
    }
  }, [selectedIndex])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          dir={dir}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-start justify-center p-3 sm:p-6 md:pt-20 overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 bg-navy/60 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-2xl overflow-hidden rounded-3xl border border-white/20 bg-white shadow-2xl z-10"
          >
            <div className="relative flex items-center border-b border-slate-200 px-5 py-4">
              <Search size={20} className="text-customBlue shrink-0 me-3" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setSelectedIndex(0)
                }}
                onKeyDown={handleInputKeyDown}
                placeholder={t('commandPalette.placeholder')}
                className="w-full text-base font-bold text-deepBlue placeholder:text-slate-400 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('')
                    setSelectedIndex(0)
                  }}
                  className="rounded-lg p-1 text-slate-400 hover:text-deepBlue"
                >
                  <X size={16} />
                </button>
              )}
              <kbd className="hidden sm:inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500 ms-2 border border-slate-200 whitespace-nowrap">
                {t('commandPalette.escClose')}
              </kbd>
            </div>

            <div
              ref={resultsContainerRef}
              className="max-h-[60vh] overflow-y-auto p-3 space-y-1 divide-y divide-slate-100"
            >
              {filteredItems.length > 0 ? (
                filteredItems.map((item, idx) => {
                  const isSelected = idx === selectedIndex
                  return (
                    <div
                      key={item.id}
                      data-index={idx}
                      onClick={() => handleItemSelect(item)}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      className={`group flex items-center justify-between p-3.5 rounded-2xl cursor-pointer transition-all duration-150 ${
                        isSelected
                          ? 'bg-deepBlue text-white shadow-sm'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
                            isSelected
                              ? 'bg-white/15 text-customOrange'
                              : 'bg-slate-100 text-deepBlue group-hover:bg-deepBlue/5'
                          }`}
                        >
                          {item.category === 'courses' && <BookOpen size={18} />}
                          {item.category === 'themes' && <Sparkles size={18} />}
                          {item.category === 'pages' && <Compass size={18} />}
                          {item.category === 'actions' && <Zap size={18} />}
                          {item.category === 'articles' && <FileText size={18} />}
                        </div>

                        <div className="min-w-0 flex-1 text-start">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-sm font-black truncate ${
                                isSelected ? 'text-white' : 'text-deepBlue'
                              }`}
                            >
                              {item.title}
                            </span>
                            {item.badge && (
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                  isSelected
                                    ? 'bg-white/20 text-white'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <p
                            className={`text-xs truncate mt-0.5 ${
                              isSelected ? 'text-white/80' : 'text-slate-500'
                            }`}
                          >
                            {item.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="ms-3 shrink-0 flex items-center">
                        <ArrowLeftIcon
                          size={16}
                          className={`transition transform ${
                            isSelected
                              ? 'text-customOrange'
                              : 'text-slate-300 group-hover:text-slate-500'
                          }`}
                        />
                      </div>
                    </div>
                  )
                })
              ) : searchingArticles ? null : (
                <div className="py-12 text-center">
                  <Search size={32} className="mx-auto text-slate-300 mb-2" />
                  <p className="text-sm font-bold text-deepBlue">{t('commandPalette.emptyTitle')}</p>
                  <p className="text-xs text-slate-400 mt-1">{t('commandPalette.emptySubtitle')}</p>
                </div>
              )}
              {searchingArticles && (
                <p role="status" className="flex items-center justify-center gap-2 py-4 text-xs font-bold text-slate-500">
                  <Loader2 size={14} className="animate-spin" aria-hidden />
                  {t('commandPalette.searchingArticles')}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 bg-paper px-5 py-3 text-xs text-slate-500 font-bold">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5">
                  <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px]">↑</kbd>
                  <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px]">↓</kbd>
                  <span>{t('commandPalette.hintNavigate')}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px]">↵</kbd>
                  <span>{t('commandPalette.hintSelect')}</span>
                </span>
              </div>

              <span className="text-[11px] text-customBlue font-black">
                {t('commandPalette.brandFooter')}
              </span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
