// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SEGMENTED_ITEM_CLASSES } from '@/ui/segmented-control'
import { SegmentedButton } from '@/ui/SegmentedButton'
import { SegmentedTabs } from '@/ui/SegmentedTabs'

afterEach(() => {
  cleanup()
})

function boxClasses(button: HTMLElement): string[] {
  return [...button.classList].filter((name) => {
    return name.startsWith('size-') || name.startsWith('w-') || name.startsWith('h-')
  })
}

describe('SegmentedButton', () => {
  it('keeps the square box when the selection changes', () => {
    const { rerender } = render(
      <SegmentedButton label="Brush" isSelected={false}>
        <span>icon</span>
      </SegmentedButton>,
    )

    const rest = screen.getByRole('button', { name: 'Brush' })
    const restBox = boxClasses(rest)

    expect(restBox).toEqual(['size-[var(--control-md)]'])
    expect(rest.getAttribute('aria-pressed')).toBe('false')
    expect(rest.classList.contains('accent-surface')).toBe(false)

    rerender(
      <SegmentedButton label="Brush" isSelected>
        <span>icon</span>
      </SegmentedButton>,
    )

    const selected = screen.getByRole('button', { name: 'Brush' })

    expect(boxClasses(selected)).toEqual(restBox)
    expect(selected.getAttribute('aria-pressed')).toBe('true')
    expect(selected.classList.contains('accent-surface')).toBe(true)
  })

  it('sizes every token as a square', () => {
    render(
      <>
        <SegmentedButton label="Small" size="sm" isSelected={false}>
          <span>icon</span>
        </SegmentedButton>
        <SegmentedButton label="Large" size="lg" isSelected={false}>
          <span>icon</span>
        </SegmentedButton>
      </>,
    )

    expect(boxClasses(screen.getByRole('button', { name: 'Small' }))).toEqual([
      'size-[var(--control-sm)]',
    ])

    expect(boxClasses(screen.getByRole('button', { name: 'Large' }))).toEqual([
      'size-[var(--control-lg)]',
    ])
  })

  it('applies the shared item box to segmented tabs', () => {
    render(
      <SegmentedTabs
        options={[{ value: 'image', label: 'Image' }]}
        value="image"
        onValueChange={vi.fn()}
      />,
    )

    const tab = screen.getByRole('tab', { name: 'Image' })

    for (const name of SEGMENTED_ITEM_CLASSES.split(' ')) {
      expect(tab.classList.contains(name)).toBe(true)
    }
  })
})
