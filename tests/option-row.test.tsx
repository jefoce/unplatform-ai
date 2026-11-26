// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { OptionRow } from '@/features/tools/option-row'

function handleNothing(): void {}

afterEach(() => {
  cleanup()
})

describe('OptionRow', () => {
  it('marks the selected row and shows a check', () => {
    const { container } = render(<OptionRow selected title="Faces" onSelect={handleNothing} />)

    const row = screen.getByRole('radio', { name: 'Faces' })

    expect(row.getAttribute('aria-checked')).toBe('true')
    expect(row.parentElement?.className).toContain('glass-control')
    expect(container.querySelector('svg')).not.toBeNull()
  })

  it('moves selection with the arrow keys', () => {
    const onSecond = vi.fn()

    render(
      <div role="radiogroup">
        <OptionRow selected title="Faces" onSelect={handleNothing} />
        <OptionRow selected={false} title="Denoise" onSelect={onSecond} />
      </div>,
    )

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Faces' }), { key: 'ArrowDown' })

    expect(onSecond).toHaveBeenCalledTimes(1)
  })
})
