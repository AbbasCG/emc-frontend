import { useEffect, useState } from 'react'
import { fetchKnowledgeCategoryOptions, fetchKnowledgeDepartments, type KnowledgeOption } from '@/api/knowledgeApi'

export type OptionsState = 'loading' | 'ready' | 'failed'

/**
 * Categories and departments for the article editor's selects (ids, as the API validates them), each with its own state so the
 * editor can tell "still loading" and "failed to load" from "there are none".
 */
export function useArticleEditorOptions() {
  const [categories, setCategories] = useState<KnowledgeOption[]>([])
  const [departments, setDepartments] = useState<KnowledgeOption[]>([])
  const [categoriesState, setCategoriesState] = useState<OptionsState>('loading')
  const [departmentsState, setDepartmentsState] = useState<OptionsState>('loading')

  useEffect(() => {
    let cancelled = false
    fetchKnowledgeCategoryOptions().then(
      (rows) => {
        if (cancelled) return
        setCategories(rows)
        setCategoriesState('ready')
      },
      () => {
        if (!cancelled) setCategoriesState('failed')
      },
    )
    fetchKnowledgeDepartments().then(
      (rows) => {
        if (cancelled) return
        setDepartments(rows)
        setDepartmentsState('ready')
      },
      () => {
        if (!cancelled) setDepartmentsState('failed')
      },
    )
    return () => {
      cancelled = true
    }
  }, [])

  return { categories, departments, categoriesState, departmentsState }
}
