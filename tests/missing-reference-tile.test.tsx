// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FrameSlotCard } from '@/features/generator/frames/FrameSlotCard'
import { ReferenceThumb } from '@/features/generator/references/ReferenceThumb'

import { Observer } from './helpers/history'
import { upload } from './helpers/validation-fixtures'

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => {
    return { addEventListener: vi.fn(), matches: false, removeEventListener: vi.fn() }
  })

  vi.stubGlobal('ResizeObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('missing reference tiles', () => {
  it('shows File missing with Relink and Remove actions', () => {
    const onRelink = vi.fn()
    const onRemove = vi.fn()
    const gone = upload('gone', 'image', { missing: true, originalName: 'gone.png' })

    render(<ReferenceThumb upload={gone} label="Image 1" onRelink={onRelink} onRemove={onRemove} />)

    expect(screen.getByText('File missing')).toBeDefined()
    expect(document.querySelector('img')).toBeNull()
    expect(document.querySelector('[data-broken-overlay] [data-broken-title]')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Relink/ }))
    expect(onRelink).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /Remove/ }))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('offers Relink and visible Remove on a broken frame slot', () => {
    const onPress = vi.fn()
    const onRemove = vi.fn()

    render(
      <FrameSlotCard
        label="Start frame"
        upload={upload('frame', 'image', { missing: true })}
        hasFrame
        isBroken
        isPreviewable={false}
        isDisabled={false}
        onPress={onPress}
        onRemove={onRemove}
      />,
    )

    expect(screen.getByText('File missing')).toBeDefined()
    expect(document.querySelector('img')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Remove start frame' })).toHaveLength(1)

    expect(screen.getByRole('button', { name: 'Remove start frame' }).textContent?.trim()).toBe(
      'Remove',
    )

    fireEvent.click(screen.getByRole('button', { name: /Relink/ }))
    expect(onPress).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Remove start frame' }))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })
})
