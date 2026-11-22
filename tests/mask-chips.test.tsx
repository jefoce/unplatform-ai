// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMaskSlots, MASK_COLORS, MASK_LIMIT } from '@/core/tools/mask/masks'
import { MaskChips } from '@/features/tools/mask/mask-chips'
import { useMaskSetStore } from '@/features/tools/mask/use-mask-set-store'

beforeEach(() => {
  useMaskSetStore.setState({ activeId: null })
})

afterEach(() => {
  cleanup()
})

describe('mask chips', () => {
  it('shows up to eight color chips and selects one', () => {
    const slots = createMaskSlots({ refs: [], width: 8, height: 4 })
    const onSelect = vi.fn()

    useMaskSetStore.setState({ activeId: slots[0]?.id ?? null })

    render(
      <MaskChips
        slots={slots}
        canAdd
        canDelete={false}
        onAdd={vi.fn()}
        onSelect={onSelect}
        onDelete={vi.fn()}
      />,
    )

    expect(MASK_COLORS).toHaveLength(MASK_LIMIT)

    expect(screen.getByRole('button', { name: 'Region 1' }).getAttribute('aria-pressed')).toBe(
      'true',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Region 1' }))

    expect(onSelect).toHaveBeenCalledWith('accent')
  })

  it('adds a chip and disables add at eight', () => {
    const onAdd = vi.fn()
    const slots = createMaskSlots({ refs: [], width: 8, height: 4 })

    const fullSlots = MASK_COLORS.map((color) => {
      return { id: color, mask: null, ref: `${color}.png`, hasContent: true }
    })

    useMaskSetStore.setState({ activeId: slots[0]?.id ?? null })

    const view = render(
      <MaskChips
        slots={slots}
        canAdd
        canDelete={false}
        onAdd={onAdd}
        onSelect={vi.fn()}
        onDelete={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Add mask' }))

    expect(onAdd).toHaveBeenCalledOnce()

    view.rerender(
      <MaskChips
        slots={fullSlots}
        canAdd={false}
        canDelete={false}
        onAdd={onAdd}
        onSelect={vi.fn()}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Add mask' })).toHaveProperty('disabled', true)
  })
})

describe('mask chip deletion', () => {
  it('deletes the active chip only when the last one may go', () => {
    const onDelete = vi.fn()
    const slots = createMaskSlots({ refs: [], width: 8, height: 4 })

    const view = render(
      <MaskChips
        slots={slots}
        canAdd
        canDelete={false}
        onAdd={vi.fn()}
        onSelect={vi.fn()}
        onDelete={onDelete}
      />,
    )

    expect(screen.getByRole('button', { name: 'Delete mask' })).toHaveProperty('disabled', true)

    view.rerender(
      <MaskChips
        slots={slots}
        canAdd
        canDelete
        onAdd={vi.fn()}
        onSelect={vi.fn()}
        onDelete={onDelete}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Delete mask' }))

    expect(onDelete).toHaveBeenCalledOnce()
  })
})
