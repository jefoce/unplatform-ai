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
  it('fills the whole card with the image', () => {
    render(<MaskReferenceCard upload={UPLOAD} onOpen={vi.fn()} onRemove={vi.fn()} />)

    const image = screen.getByAltText('primary.png')

    expect(image.className).toContain('absolute')
    expect(image.className).toContain('inset-0')
    expect(image.className).toContain('object-cover')
  })

  it('keeps the refs counter inside the card', () => {
    const { container } = render(
      <MaskReferenceCard upload={UPLOAD} onOpen={vi.fn()} onRemove={vi.fn()} />,
    )

    const card = container.querySelector('[data-mask-reference-card]')
    const counter = card?.querySelector('[data-mask-ref-count]')

    expect(counter).toBeTruthy()
    expect(counter?.textContent).toMatch(/^Refs \d+\/\d+$/)
    expect(screen.getByText('MASK').className).toContain('text-accent')
  })

  it('places the remove button at the standard tile offset', () => {
    render(<MaskReferenceCard upload={UPLOAD} onOpen={vi.fn()} onRemove={vi.fn()} />)

    const remove = screen.getByRole('button', { name: 'Remove mask' })

    expect(remove.className).toContain('-top-2')
    expect(remove.className).toContain('-right-2')
    expect(remove.className).toContain('size-4')
    expect(remove.className).toContain('hidden group-hover:flex')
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
