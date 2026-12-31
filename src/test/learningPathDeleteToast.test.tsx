import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { AxiosError, type AxiosAdapter, type AxiosResponse } from 'axios'
import { MemoryRouter } from 'react-router'
import rawToast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import apiClient from '@/api/axios'
import AppToaster from '@/components/feedback/AppToaster'
import LearningPathsManagementPage from '@/pages/super-admin/crud/LearningPathsManagementPage'

// The real client, interceptor and toaster: only the network is replaced.
const realAdapter = apiClient.defaults.adapter
let deleteStatus = 500
let deleteBody: unknown = {}

const adapter: AxiosAdapter = async (config) => {
  const respond = (status: number, data: unknown): AxiosResponse => ({ status, data, statusText: '', headers: {}, config })
  if (config.method === 'delete') {
    throw new AxiosError('failed', AxiosError.ERR_BAD_RESPONSE, config, null, respond(deleteStatus, deleteBody))
  }
  return respond(200, {
    success: true,
    data: [{ id: 7, title: 'مسار تجريبي', slug: 'demo', status: 'draft', courses: [], courses_count: 0, students_count: 0 }],
    meta: { total: 1, current_page: 1, last_page: 1, per_page: 20 },
  })
}

async function failToDelete(status: number, body: unknown) {
  deleteStatus = status
  deleteBody = body
  render(<MemoryRouter><AppToaster /><LearningPathsManagementPage /></MemoryRouter>)
  await screen.findAllByText('مسار تجريبي')
  fireEvent.click(screen.getByTitle('حذف'))
  fireEvent.click(await screen.findByRole('button', { name: 'حذف', description: '' }))
  await waitFor(() => expect(screen.getAllByRole('status').length).toBeGreaterThan(0))
}

describe('a failed learning path delete shows one message', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    apiClient.defaults.adapter = adapter
  })
  afterEach(() => {
    apiClient.defaults.adapter = realAdapter
    act(() => rawToast.remove())
    vi.unstubAllGlobals()
  })

  it('the page text on a plain 500', async () => {
    await failToDelete(500, { message: 'Server Error' })
    expect(screen.getAllByRole('status').map((el) => el.textContent)).toEqual(['فشل حذف المسار'])
  })

  it("the server's reason when it refuses", async () => {
    await failToDelete(422, { message: 'لا يمكن حذف مسار فيه طلاب مسجلون.' })
    expect(screen.getAllByRole('status').map((el) => el.textContent)).toEqual(['لا يمكن حذف مسار فيه طلاب مسجلون.'])
  })
})
