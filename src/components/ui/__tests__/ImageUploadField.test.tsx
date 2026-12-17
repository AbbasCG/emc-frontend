import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import ImageUploadField from '../ImageUploadField'
import { resetImageUploadSpecsCache } from '@/api/imageUploadSpecsApi'

const get = vi.fn()
vi.mock('@/api/axios', () => ({ default: { get: (...args: unknown[]) => get(...args) } }))

let urlCount = 0
beforeEach(() => {
  resetImageUploadSpecsCache()
  get.mockReset()
  get.mockRejectedValue(new Error('Network Error'))
  urlCount = 0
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
})
