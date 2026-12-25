// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SEGMENTED_ITEM_CLASSES } from '@/ui/segmented-control'
import { SegmentedControl } from '@/ui/SegmentedControl'

afterEach(() => {
  cleanup()
})

const OPTIONS = [
  { value: 'list', label: 'List' },
  { value: 'grid', label: 'Grid' },
]

function heightClasses(tab: HTMLElement): string[] {
  return [...tab.classList].filter((name) => {
    return name.startsWith('h-')
  })
}

describe('SegmentedControl', () => {
  it('keeps the item box when the selection changes', () => {
    const { rerender } = render(
      <SegmentedControl options={OPTIONS} value="list" onChange={vi.fn()} />,
    )

    const rest = screen.getByRole('tab', { name: 'List' })
    const restBox = heightClasses(rest)

    expect(restBox).toEqual(['h-[var(--control-md)]'])
    expect(rest.getAttribute('aria-selected')).toBe('true')

    rerender(<SegmentedControl options={OPTIONS} value="grid" onChange={vi.fn()} />)

    const selected = screen.getByRole('tab', { name: 'Grid' })

    expect(heightClasses(selected)).toEqual(restBox)
    expect(selected.getAttribute('aria-selected')).toBe('true')
  })

  it('sizes every item by the control token', () => {
    const { rerender } = render(
      <SegmentedControl options={OPTIONS} value="list" onChange={vi.fn()} size="sm" />,
    )

    expect(heightClasses(screen.getByRole('tab', { name: 'List' }))).toEqual([
      'h-[var(--control-sm)]',
    ])

    rerender(<SegmentedControl options={OPTIONS} value="list" onChange={vi.fn()} size="lg" />)

    expect(heightClasses(screen.getByRole('tab', { name: 'List' }))).toEqual([
      'h-[var(--control-lg)]',
    ])
  })

  it('applies the shared item box and reports the picked value', () => {
    const onChange = vi.fn()

    render(<SegmentedControl options={OPTIONS} value="list" onChange={onChange} />)

    const tab = screen.getByRole('tab', { name: 'Grid' })

    for (const name of SEGMENTED_ITEM_CLASSES.split(' ')) {
      expect(tab.classList.contains(name)).toBe(true)
    }

    fireEvent.click(tab)

    expect(onChange).toHaveBeenCalledWith('grid')
  })

  it('moves one pill to the selected item', () => {
    const { container, rerender } = render(
      <SegmentedControl options={OPTIONS} value="list" onChange={vi.fn()} />,
    )

    const pill = container.querySelector<HTMLElement>('[data-segment-pill]')

    const start = pill?.style.left

    rerender(<SegmentedControl options={OPTIONS} value="grid" onChange={vi.fn()} />)

    expect(container.querySelector('[data-segment-pill]')).toBe(pill)
    expect(pill?.style.left).not.toBe(start)
  })

  it('keeps the name of an icon-only item and draws its divider', () => {
    const options = [
      ...OPTIONS,
      { value: 'cut', label: 'Timeline', icon: <i />, hasDivider: true, isIconOnly: true },
    ]

    const { container } = render(
      <SegmentedControl options={options} value="list" onChange={vi.fn()} />,
    )

    expect(screen.getByRole('tab', { name: 'Timeline' })).toBeTruthy()
    expect(container.querySelectorAll('[data-segment-divider]')).toHaveLength(1)
  })
})
