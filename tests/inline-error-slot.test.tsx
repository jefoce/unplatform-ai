// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { InlineErrorSlot } from '@/features/shared/InlineErrorSlot'

afterEach(() => {
  cleanup()
})

describe('inline error slot', () => {
  it('keeps a fixed height with an error indicator and shows the message in its popover', () => {
    const message = 'Clean up works up to 5152 × 2880. Use a smaller version.'

    render(<InlineErrorSlot message={message} />)

    const slot = document.querySelector<HTMLElement>('[data-tool-error-slot]')
    const chip = screen.getByRole('button', { name: '1 errors' })

    expect(slot?.className).toContain('h-7')
    expect(chip.textContent).toBe('1')
    expect(document.querySelector('[data-tool-error]')).toBeNull()
    expect(screen.queryByText(message)).toBeNull()

    fireEvent.click(chip)

    expect(screen.getByText(message)).toBeDefined()
  })

  it('keeps the same fixed-height slot when there is no error', () => {
    render(<InlineErrorSlot message={null} fallback="1024 × 1024 px" />)

    const slot = document.querySelector<HTMLElement>('[data-tool-error-slot]')

    expect(slot?.className).toContain('h-7')
    expect(slot?.textContent).toBe('1024 × 1024 px')
    expect(document.querySelector('[data-error-indicator]')).toBeNull()
  })
})
