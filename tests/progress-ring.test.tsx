// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { UploadProgressTile } from '@/features/media-picker/uploads/UploadProgressTile'
import { ProgressRing } from '@/ui/ProgressRing'

afterEach(() => {
  cleanup()
})

describe('ProgressRing', () => {
  it('keeps the default ring accessible and unchanged', () => {
    const { container } = render(<ProgressRing value={40} size={26} tone="gray" label="Jobs" />)
    const ring = screen.getByRole('img', { name: 'Jobs 40%' })

    expect(ring.getAttribute('width')).toBe('26')
    expect(ring.getAttribute('viewBox')).toBe('0 0 100 100')
    expect(container.querySelector('.stroke-\\(--status-waiting\\)')).not.toBeNull()
  })

  it('draws the compact upload ring with centered percent text', () => {
    const { container } = render(<ProgressRing value={42} size={36} variant="upload" />)
    const ring = container.querySelector<HTMLElement>('span.relative')

    expect(ring?.style.width).toBe('36px')
    expect(ring?.style.height).toBe('36px')
    expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 36 36')
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByText('42%')).toBeDefined()
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('renders the upload progress tile through the shared ring', () => {
    const item = {
      id: 'upload-1',
      file: new File(['proof'], 'proof.jpg', { type: 'image/jpeg' }),
      progress: 64,
    }

    const { container } = render(<UploadProgressTile item={item} />)

    expect(screen.getByText('64%')).toBeDefined()
    expect(screen.getByText('proof.jpg')).toBeDefined()
    expect(container.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 36 36')
  })
})
