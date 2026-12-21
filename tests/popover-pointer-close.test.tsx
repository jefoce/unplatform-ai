// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { OptionPopover } from '@/ui/OptionPopover'

import { Observer } from './helpers/history'

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('pointer opened popover', () => {
  it('leaves focus off the trigger on Escape after a pointer open', async () => {
    render(
      <OptionPopover
        label="Resolution"
        options={['1K', '2K']}
        labels={{ '1K': '1K', '2K': '2K' }}
        value="1K"
        onValueChange={vi.fn()}
      />,
    )

    const trigger = screen.getByRole('button', { name: 'Resolution: 1K' })

    trigger.focus()
    fireEvent.pointerDown(trigger)
    fireEvent.mouseDown(trigger)
    fireEvent.click(trigger)

    const group = await screen.findByRole('radiogroup', { name: 'Resolution' })

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    fireEvent.keyDown(group, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('radiogroup')).toBeNull()
    })

    expect(document.activeElement).not.toBe(trigger)
  })
})
