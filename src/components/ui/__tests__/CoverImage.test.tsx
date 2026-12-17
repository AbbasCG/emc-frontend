import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import CoverImage from '../CoverImage'
import { coverImageCandidates } from '@/utils/coverImage'

describe('CoverImage', () => {
  it('shows the whole image (contain) in a fixed 16:9 frame', () => {
    render(<CoverImage src="/detail.webp" cardSrc="/card.webp" alt="غلاف" data-testid="frame" />)
    const frame = screen.getByTestId('frame')
    expect(frame.style.aspectRatio).toMatch(/^1\.777/)
    const img = screen.getByRole('img', { name: 'غلاف' })
    expect(img.className).toContain('object-contain')
    expect(img.className).not.toContain('object-cover')
    expect(img).toHaveAttribute('loading', 'lazy')
  })

  it('cards use image_card_url, details use image_url', () => {
    const { rerender } = render(<CoverImage src="/detail.webp" cardSrc="/card.webp" alt="غلاف" />)
    expect(screen.getByRole('img', { name: 'غلاف' })).toHaveAttribute('src', '/card.webp')
    rerender(<CoverImage src="/detail.webp" cardSrc="/card.webp" alt="غلاف" variant="detail" />)
    expect(screen.getByRole('img', { name: 'غلاف' })).toHaveAttribute('src', '/detail.webp')
  })

  it('a card without image_card_url falls back to image_url (older server)', () => {
    render(<CoverImage src="/detail.webp" alt="غلاف" />)
    expect(screen.getByRole('img', { name: 'غلاف' })).toHaveAttribute('src', '/detail.webp')
  })

  it('a broken image tries the other URL, then the placeholder', () => {
    render(<CoverImage src="/detail.webp" cardSrc="/card.webp" alt="غلاف" data-testid="frame" />)
    fireEvent.error(screen.getByRole('img', { name: 'غلاف' }))
    expect(screen.getByRole('img', { name: 'غلاف' })).toHaveAttribute('src', '/detail.webp')
    fireEvent.error(screen.getByRole('img', { name: 'غلاف' }))
    expect(screen.getByTestId('frame')).toHaveAttribute('data-cover-state', 'fallback')
    expect(screen.getByRole('img', { name: 'غلاف' }).getAttribute('src')).toMatch(/^data:image\/svg\+xml/)
  })

  it('no image at all → placeholder, frame keeps its size', () => {
    render(<CoverImage src={null} alt="غلاف" ratio={16 / 10} data-testid="frame" />)
    expect(screen.getByTestId('frame').style.aspectRatio).toMatch(/^1\.6/)
    expect(screen.getByTestId('frame')).toHaveAttribute('data-cover-state', 'fallback')
  })

  it('candidates drop blanks and duplicates', () => {
    expect(coverImageCandidates('/a', '/a', 'card')).toEqual(['/a'])
    expect(coverImageCandidates(' ', '/c', 'detail')).toEqual(['/c'])
  })
})
