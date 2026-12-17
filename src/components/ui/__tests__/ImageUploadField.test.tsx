import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import ImageUploadField from '../ImageUploadField'
import { resetImageUploadSpecsCache } from '@/api/imageUploadSpecsApi'

const get = vi.fn()
vi.mock('@/api/axios', () => ({ default: { get: (...args: unknown[]) => get(...args) } }))
const errorToast = vi.fn()
vi.mock('@/lib/toast', () => ({ errorToast: (...args: unknown[]) => errorToast(...args) }))

let urlCount = 0
beforeEach(() => {
  resetImageUploadSpecsCache()
  get.mockReset()
  get.mockRejectedValue(new Error('Network Error'))
  urlCount = 0
  errorToast.mockReset()
  URL.createObjectURL = vi.fn(() => `blob:pick-${++urlCount}`)
  URL.revokeObjectURL = vi.fn()
})

function imageFile(name = 'cover.png', size = 1024, type = 'image/png'): File {
  const f = new File(['x'], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

function pick(file: File) {
  fireEvent.change(screen.getByTestId('image-upload-input'), { target: { files: [file] } })
}

function loadPreview(width: number, height: number) {
  const img = screen.getByTestId('image-upload-preview') as HTMLImageElement
  Object.defineProperty(img, 'naturalWidth', { value: width, configurable: true })
  Object.defineProperty(img, 'naturalHeight', { value: height, configurable: true })
  fireEvent.load(img)
}

describe('ImageUploadField', () => {
  it('says the recommended size, formats and max size before a file is chosen (static fallback)', async () => {
    render(<ImageUploadField kind="program_cover" label="صورة الغلاف" />)
    const guidance = screen.getByTestId('image-upload-guidance')
    expect(guidance).toHaveTextContent('1600×900')
    expect(guidance).toHaveTextContent('16:9')
    expect(guidance).toHaveTextContent('JPG أو PNG أو WEBP')
    expect(guidance).toHaveTextContent('5 ميجابايت')
    expect(screen.getByTestId('image-upload-input')).toHaveAttribute('accept', expect.stringContaining('image/webp'))
    await waitFor(() => expect(get).toHaveBeenCalledWith('/image-upload-specs', expect.anything()))
  })

  it('uses the server numbers when GET /image-upload-specs answers', async () => {
    get.mockResolvedValue({
      data: { data: [{ kind: 'avatar', label_ar: 'صورة', recommended_width: 600, recommended_height: 600, ratio: '1:1', accept: ['jpg', 'png'], max_kb: 2048 }] },
    })
    render(<ImageUploadField kind="avatar" label="الصورة" />)
    await waitFor(() => expect(screen.getByTestId('image-upload-guidance')).toHaveTextContent('2 ميجابايت'))
    expect(screen.getByTestId('image-upload-guidance')).toHaveTextContent('600×600')
  })

  it('previews the picked image whole before saving, in place of the saved one', async () => {
    const onFileChange = vi.fn()
    render(<ImageUploadField kind="program_cover" label="صورة الغلاف" currentUrl="/old.webp" onFileChange={onFileChange} />)
    expect(screen.getByTestId('image-upload-current')).toHaveAttribute('src', '/old.webp')
    pick(imageFile())
    await waitFor(() => expect(onFileChange).toHaveBeenCalled())
    const preview = screen.getByTestId('image-upload-preview')
    expect(preview).toHaveAttribute('src', 'blob:pick-1')
    expect(preview.className).toContain('object-contain')
  })

  it('gives a gentle hint (not an error) when the ratio differs from the recommended one', async () => {
    render(<ImageUploadField kind="program_cover" label="صورة الغلاف" />)
    pick(imageFile())
    await screen.findByTestId('image-upload-preview')
    loadPreview(1000, 1000)
    expect(screen.getByTestId('image-upload-ratio-hint')).toHaveTextContent('ستظهر كاملة مع مساحة فارغة حولها')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('no hint for a 16:9 image', async () => {
    render(<ImageUploadField kind="program_cover" label="صورة الغلاف" />)
    pick(imageFile())
    await screen.findByTestId('image-upload-preview')
    loadPreview(1600, 900)
    expect(screen.queryByTestId('image-upload-ratio-hint')).toBeNull()
  })

  it('refuses an oversized file with the real limit, in Arabic', async () => {
    const onFileChange = vi.fn()
    render(<ImageUploadField kind="program_cover" label="صورة الغلاف" onFileChange={onFileChange} />)
    pick(imageFile('big.jpg', 6 * 1024 * 1024, 'image/jpeg'))
    expect(await screen.findByTestId('image-upload-error')).toHaveTextContent('حجم الصورة أكبر من الحد المسموح (5 ميجابايت)')
    expect(onFileChange).not.toHaveBeenCalled()
  })

  it('an endpoint limit (maxKb) wins over the kind limit', async () => {
    render(<ImageUploadField kind="trainer_photo" label="صورة" maxKb={2048} />)
    expect(screen.getByTestId('image-upload-guidance')).toHaveTextContent('2 ميجابايت')
    pick(imageFile('p.jpg', 2.5 * 1024 * 1024, 'image/jpeg'))
    expect(await screen.findByTestId('image-upload-error')).toHaveTextContent('2 ميجابايت')
  })

  it('refuses an unsupported format', async () => {
    render(<ImageUploadField kind="program_cover" label="صورة الغلاف" />)
    pick(imageFile('a.bmp', 100, 'image/bmp'))
    expect(await screen.findByTestId('image-upload-error')).toHaveTextContent('صيغة الصورة غير مدعومة')
  })

  it('keeps showing the previous image when the upload fails, with an Arabic message', async () => {
    const onUpload = vi.fn().mockRejectedValue({ response: { status: 500, data: {} } })
    render(<ImageUploadField kind="avatar" label="الصورة" currentUrl="/old.webp" onUpload={onUpload} />)
    await act(async () => {
      pick(imageFile())
    })
    await waitFor(() => expect(onUpload).toHaveBeenCalled())
    expect(await screen.findByTestId('image-upload-error')).toHaveTextContent('بقيت الصورة السابقة كما هي')
    expect(screen.getByTestId('image-upload-current')).toHaveAttribute('src', '/old.webp')
    expect(screen.queryByTestId('image-upload-preview')).toBeNull()
  })

  it('a 413 and a network failure have their own messages', async () => {
    const onUpload = vi.fn().mockRejectedValueOnce({ response: { status: 413 } }).mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' })
    render(<ImageUploadField kind="avatar" label="الصورة" currentUrl="/old.webp" onUpload={onUpload} />)
    await act(async () => {
      pick(imageFile())
    })
    expect(await screen.findByTestId('image-upload-error')).toHaveTextContent('أكبر مما يقبله الخادم')
    await act(async () => {
      pick(imageFile('b.png'))
    })
    await waitFor(() => expect(screen.getByTestId('image-upload-error')).toHaveTextContent('تعذّر الاتصال بالخادم'))
    expect(screen.getByTestId('image-upload-current')).toHaveAttribute('src', '/old.webp')
  })

  it('ignores a drop or a pick while an upload is running: immediate mode never starts a second upload', async () => {
    let finish: () => void = () => {}
    const onUpload = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    render(<ImageUploadField kind="avatar" label="الصورة" currentUrl="/old.webp" onUpload={onUpload} />)
    await act(async () => {
      pick(imageFile('a.png'))
    })
    expect(onUpload).toHaveBeenCalledTimes(1)

    const frame = screen.getByTestId('image-upload-preview').parentElement as HTMLElement
    await act(async () => {
      fireEvent.drop(frame, { dataTransfer: { files: [imageFile('dropped.png')] } })
      pick(imageFile('b.png'))
    })
    expect(onUpload).toHaveBeenCalledTimes(1)

    await act(async () => {
      finish()
    })
    await act(async () => {
      fireEvent.drop(screen.getByTestId('image-upload-current').parentElement as HTMLElement, { dataTransfer: { files: [imageFile('next.png')] } })
    })
    expect(onUpload).toHaveBeenCalledTimes(2)
  })

  it('releases the preview URL when the pick is replaced and when it is cancelled', async () => {
    render(<ImageUploadField kind="program_cover" label="صورة الغلاف" currentUrl="/old.webp" />)
    await act(async () => {
      pick(imageFile('a.png'))
    })
    expect(screen.getByTestId('image-upload-preview')).toHaveAttribute('src', 'blob:pick-1')
    await act(async () => {
      pick(imageFile('b.png'))
    })
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:pick-1')
    expect(screen.getByTestId('image-upload-preview')).toHaveAttribute('src', 'blob:pick-2')

    fireEvent.click(screen.getByRole('button', { name: /التراجع عن الاختيار/ }))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:pick-2')
    expect(screen.getByTestId('image-upload-current')).toHaveAttribute('src', '/old.webp')
  })

  it('under StrictMode the shown preview URL is never one that was already revoked', async () => {
    render(
      <StrictMode>
        <ImageUploadField kind="program_cover" label="صورة الغلاف" />
      </StrictMode>,
    )
    await act(async () => {
      pick(imageFile('a.png'))
    })
    const shown = screen.getByTestId('image-upload-preview').getAttribute('src')
    const revoked = vi.mocked(URL.revokeObjectURL).mock.calls.map(([u]) => u)
    expect(shown).toMatch(/^blob:pick-/)
    expect(revoked).not.toContain(shown)
  })

  it('a failure that lands after the field closed still reaches the person as an error toast', async () => {
    let fail: (e: unknown) => void = () => {}
    const onUpload = vi.fn(() => new Promise<void>((_, reject) => { fail = reject }))
    const { unmount } = render(<ImageUploadField kind="trainer_photo" label="الصورة" onUpload={onUpload} />)
    await act(async () => {
      pick(imageFile('a.png'))
    })
    unmount()
    await act(async () => {
      fail({ response: { status: 500, data: {} } })
    })
    expect(errorToast).toHaveBeenCalledWith(expect.stringContaining('بقيت الصورة السابقة كما هي'))
  })
})
