import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import axios from 'axios'
import { AiDraftError, buildProgramDraftBody, normalizeAiDraftError, parseAiDraftStatus, parseProgramDraftResult } from '@/api/aiDraftApi'
import { parseWorkshopRequestProgramPrefill } from '@/api/workshopRequestsApi'

/**
 * The way in: «إنشاء مسودة ورشة من الطلب» on a workshop request (page access to the programs console + a prefill the server
 * allows), `?from_request={id}` opening the console's create form as a NEW workshop, and the contract parsers.
 */
const hoisted = vi.hoisted(() => ({
  canAccess: true as boolean | null,
  prefill: vi.fn(),
  formProps: [] as Array<{ open: boolean; initial: unknown; sourceWorkshopRequestId?: number | null }>,
}))

vi.mock('@/contexts/PageAccessContext', () => ({ usePageAccess: () => ({ canAccessPath: () => hoisted.canAccess }) }))
vi.mock('@/api/workshopRequestsApi', async (orig) => ({
  ...(await orig<typeof import('@/api/workshopRequestsApi')>()),
  fetchWorkshopRequestProgramPrefill: hoisted.prefill,
}))
vi.mock('@/api/superAdminCatalogApi', () => ({
  fetchAdminCoursesPage: vi.fn(async () => ({ rows: [], meta: { current_page: 1, last_page: 1, per_page: 24, total: 0 }, summary: null })),
  fetchTracksStrict: vi.fn(async () => ({ ok: true, rows: [] })),
}))
vi.mock('@/api/adminInstructorsApi', () => ({ fetchAdminInstructors: vi.fn(async () => []) }))
vi.mock('@/api/adminCoursesApi', () => ({
  deleteCourse: vi.fn(),
  fetchDepartmentOptions: vi.fn(async () => []),
  patchCoursePublishState: vi.fn(),
  patchCourseStatus: vi.fn(),
}))
vi.mock('@/api/learningPathsApi', () => ({ fetchAdminLearningPaths: vi.fn(async () => ({ data: [] })) }))
vi.mock('@/api/programFinanceApi', () => ({ programFinanceApi: {} }))
vi.mock('@/pages/super-admin/crud/programs/CourseProgramFormModal', () => ({
  CourseProgramFormModal: (props: { open: boolean; initial: unknown; sourceWorkshopRequestId?: number | null; onClose: () => void }) => {
    hoisted.formProps.push({ open: props.open, initial: props.initial, sourceWorkshopRequestId: props.sourceWorkshopRequestId })
    return props.open ?
        <div role="dialog" data-testid="create-form" data-source={String(props.sourceWorkshopRequestId ?? '')}>
          <button type="button" onClick={props.onClose}>إغلاق</button>
        </div>
      : null
  },
}))
vi.mock('@/pages/super-admin/crud/programs/AssignInstructorModal', () => ({ AssignInstructorModal: () => null }))
vi.mock('@/pages/super-admin/crud/programs/ScheduleCourseModal', () => ({ ScheduleCourseModal: () => null }))

import ProgramsConsolePage from '@/pages/super-admin/crud/programs/ProgramsConsolePage'
import { CreateWorkshopFromRequestButton } from '@/components/programs/aiAssist/CreateWorkshopFromRequestButton'

function LocationProbe() {
  const loc = useLocation()
  return <output data-testid="location">{`${loc.pathname}${loc.search}`}</output>
}

beforeEach(() => {
  hoisted.canAccess = true
  hoisted.prefill.mockReset()
  hoisted.formProps = []
})

describe('«إنشاء مسودة ورشة من الطلب» on the request page', () => {
  function mountButton(props: { currentStep?: number; rejected?: boolean } = {}) {
    return render(
      <MemoryRouter initialEntries={['/dashboard/admin/workshop-requests/7']}>
        <Routes>
          <Route path="*" element={<><CreateWorkshopFromRequestButton requestId={7} currentStep={props.currentStep ?? 2} rejected={props.rejected} /><LocationProbe /></>} />
        </Routes>
      </MemoryRouter>,
    )
  }

  it.each([1, 3, 7])('is hidden, and asks nothing, when the request is at step %i', (step) => {
    hoisted.prefill.mockResolvedValue({ ok: true, prefill: {} })
    mountButton({ currentStep: step })
    expect(screen.queryByRole('button', { name: 'إنشاء مسودة ورشة من الطلب' })).toBeNull()
    expect(hoisted.prefill).not.toHaveBeenCalled()
  })

  it('is hidden, and asks nothing, for a rejected request even at step 2', () => {
    hoisted.prefill.mockResolvedValue({ ok: true, prefill: {} })
    mountButton({ rejected: true })
    expect(screen.queryByRole('button', { name: 'إنشاء مسودة ورشة من الطلب' })).toBeNull()
    expect(hoisted.prefill).not.toHaveBeenCalled()
  })

  it('shows for a program creator and only navigates (nothing is saved)', async () => {
    hoisted.prefill.mockResolvedValue({ ok: true, prefill: {} })
    mountButton()
    fireEvent.click(await screen.findByRole('button', { name: 'إنشاء مسودة ورشة من الطلب' }))
    expect(screen.getByTestId('location').textContent).toBe('/dashboard/admin/programs?from_request=7')
  })

  it('is hidden when the server refuses the request (403)', async () => {
    hoisted.prefill.mockResolvedValue({ ok: false, status: 403, code: 'workshop_request_forbidden' })
    mountButton()
    await waitFor(() => expect(hoisted.prefill).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'إنشاء مسودة ورشة من الطلب' })).toBeNull()
  })

  it('is hidden, and asks nothing, without access to the programs console', () => {
    hoisted.canAccess = false
    mountButton()
    expect(screen.queryByRole('button', { name: 'إنشاء مسودة ورشة من الطلب' })).toBeNull()
    expect(hoisted.prefill).not.toHaveBeenCalled()
  })
})

describe('programs console «?from_request=»', () => {
  it('opens the create form for that request once and drops the param', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/admin/programs?from_request=7']}>
        <ProgramsConsolePage />
        <LocationProbe />
      </MemoryRouter>,
    )
    const form = await screen.findByTestId('create-form')
    expect(form).toHaveAttribute('data-source', '7')
    expect(hoisted.formProps.find((p) => p.open)?.initial).toBeNull()
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/dashboard/admin/programs'))

    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }))
    await waitFor(() => expect(screen.queryByTestId('create-form')).toBeNull())
    // a later «+ إنشاء برنامج» is a plain create, not tied to the request
    fireEvent.click(screen.getAllByRole('button', { name: /إنشاء برنامج/ })[0]!)
    expect(await screen.findByTestId('create-form')).toHaveAttribute('data-source', '')
  })
})

describe('contract parsers', () => {
  it('status: can.program only when the feature is on', () => {
    expect(parseAiDraftStatus({ data: { enabled: true, can: { ticket: true, task: true, program: true } } }).can.program).toBe(true)
    expect(parseAiDraftStatus({ data: { enabled: false, can: { program: true } } }).can.program).toBeFalsy()
  })

  it('program draft: maps the fields, rejects an empty draft', () => {
    const r = parseProgramDraftResult({
      data: {
        kind: 'program',
        draft: { title: ' ع ', short_description: 'م', description: 'و', target_audience: 'ف', learning_outcomes: ['أ', ''], requirements: [], location_type: 'boat' },
        needs_confirmation: ['ن'],
      },
    })
    expect(r.draft).toEqual({ title: 'ع', shortDescription: 'م', description: 'و', targetAudience: 'ف', learningOutcomes: ['أ'], requirements: [], locationType: null })
    expect(r.needsConfirmation).toEqual(['ن'])
    expect(() => parseProgramDraftResult({ data: { draft: {} } })).toThrow(AiDraftError)
  })

  it('request body: empty idea / fields are left out', () => {
    expect(buildProgramDraftBody({ idea: '  ', workshop_request_id: 7, fields: { title: ' ورشة ', description: '', learning_outcomes: ['', 'أ'], requirements: [] } })).toEqual({
      workshop_request_id: 7,
      fields: { title: 'ورشة', learning_outcomes: ['أ'] },
    })
  })

  it('a 403 workshop_request_forbidden has its own message', () => {
    const err = new axios.AxiosError('x', 'ERR_BAD_REQUEST', undefined, undefined, { status: 403, data: { code: 'workshop_request_forbidden' }, headers: {}, statusText: '', config: {} as never })
    expect(normalizeAiDraftError(err).code).toBe('workshop_request_forbidden')
  })

  it('prefill: keeps what it understands, drops empty proposals', () => {
    const p = parseWorkshopRequestProgramPrefill({
      data: {
        request: { id: 7, program_name: 'ورشة', status: 'approved', workflow_status: 'final_approved' },
        from_request: { title: 'ورشة', target_audience: 'الكل', topics: 'محاور', categories: ['أ', 3], location_type: 'hybrid' },
        needs_decision: [
          { field: 'schedule', label_ar: 'المواعيد', value: { options: [{ option: 1, date: '2027-01-10', time: '10:00' }, { option: 2, date: null, time: null }], selected_option: null } },
          { field: 'price', label_ar: 'السعر', value: { type: 'paid', amount: '150' } },
          { field: 'instructor', label_ar: 'المدرب', value: { name: '', job_title: '' } },
        ],
      },
    })
    expect(p?.fromRequest).toEqual({ title: 'ورشة', targetAudience: 'الكل', topics: 'محاور', categories: ['أ', '3'], locationType: 'hybrid' })
    expect(p?.needsDecision).toEqual([
      { field: 'schedule', labelAr: 'المواعيد', options: [{ option: 1, date: '2027-01-10', time: '10:00' }], selectedOption: null },
      { field: 'price', labelAr: 'السعر', type: 'paid', amount: 150 },
    ])
    expect(parseWorkshopRequestProgramPrefill({ data: {} })).toBeNull()
  })
})
