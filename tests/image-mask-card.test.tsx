// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { MaskReferenceCard } from '@/features/generator/references/MaskReferenceCard'
import { ReferenceRemoveButton } from '@/features/generator/references/ReferenceRemoveButton'

const UPLOAD: UploadItem = {
  id: 'primary',
  source: 'file',
  kind: 'image',
  mime: 'image/png',
  ext: 'png',
  originalName: 'primary.png',
  sizeBytes: 1,
  createdAt: new Date(0).toISOString(),
}

afterEach(() => {
  cleanup()
})

describe('mask reference card', () => {
  it('shows the chosen image beside a twice wide MASK label', () => {
    const { container } = render(
      <MaskReferenceCard upload={UPLOAD} onOpen={vi.fn()} onRemove={vi.fn()} />,
    )

    const card = container.querySelector('[data-mask-reference-card]')
    const panel = screen.getByText('MASK').parentElement

    expect(card?.className).toContain('w-40')
    expect(panel?.className).toContain('items-center')
    expect(panel?.className).toContain('justify-center')
    expect(screen.getByAltText('primary.png')).toBeDefined()
  })

  it('opens the card and removes the whole mask from its close button', () => {
    const onOpen = vi.fn()
    const onRemove = vi.fn()

    render(<MaskReferenceCard upload={UPLOAD} onOpen={onOpen} onRemove={onRemove} />)

    fireEvent.click(screen.getByRole('button', { name: 'Open mask' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove mask' }))

    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('keeps a mask extra remove disabled with its hint', () => {
    const onRemove = vi.fn()

    render(
      <ReferenceRemoveButton
        label="extra"
        audioSrc=""
        isAudio={false}
        overlayClass="flex"
        isDisabled
        disabledHint="Remove in Mask"
        onRemove={onRemove}
      />,
    )

    const button = screen.getByRole('button', { name: 'Remove extra' })

    expect(button.getAttribute('aria-disabled')).toBe('true')

    fireEvent.click(button)

    expect(onRemove).not.toHaveBeenCalled()
  })
})
