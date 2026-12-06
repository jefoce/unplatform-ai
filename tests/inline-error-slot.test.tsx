// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { InlineErrorSlot } from '@/features/shared/InlineErrorSlot'

afterEach(() => {
  cleanup()
})

describe('inline error slot', () => {
  it('keeps a fixed height with an error and truncates the message', () => {
    const message = 'Clean up works up to 5152 × 2880. Use a smaller version.'

    render(<InlineErrorSlot message={message} />)

    const slot = document.querySelector<HTMLElement>('[data-tool-error-slot]')
    const error = document.querySelector<HTMLElement>('[data-tool-error]')

    expect(slot?.className).toContain('h-5')
    expect(error?.textContent).toBe(message)
    expect(error?.className).toContain('truncate')
  })

  it('keeps the same fixed-height slot when there is no error', () => {
    render(<InlineErrorSlot message={null} fallback="1024 × 1024 px" />)

    const slot = document.querySelector<HTMLElement>('[data-tool-error-slot]')

    expect(slot?.className).toContain('h-5')
    expect(slot?.textContent).toBe('1024 × 1024 px')
    expect(document.querySelector('[data-tool-error]')).toBeNull()
  })
})
