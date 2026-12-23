// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SettingsRow } from '@/features/generator/panel/SettingsRow'
import { useGeneratorStore } from '@/features/generator/store/store'

import { PANEL_QUALITY_CHIP_CLASS } from './helpers/quality-chip'
import { required } from './helpers/required'

vi.mock('@/lib/api/catalog', () => {
  return {
    useModelEntry: () => {
      return null
    },
  }
})

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)

  useGeneratorStore.setState({
    presetId: 'flux-3-1-video',
    quality: 'high',
    duration: 5,
    aspectRatio: '16:9',
    resolution: '1080p',
  })
})

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

describe('video quality settings trigger', () => {
  it('shows the selected quality value in the shared Sparkles chip', () => {
    render(<SettingsRow />)

    const trigger = required(
      screen.getByRole('button', { name: 'Quality: High' }),
      'video quality trigger',
    )

    const row = trigger.closest('[data-settings-row]')
    const icon = required(trigger.querySelector('svg.lucide-sparkles'), 'sparkles icon')

    expect(trigger.textContent).toBe('High')
    expect(trigger.textContent).not.toContain('Quality: High')
    expect(trigger.getAttribute('aria-label')).toBe('Quality: High')
    expect(trigger.className).toBe(PANEL_QUALITY_CHIP_CLASS)
    expect(trigger.querySelectorAll('svg')).toHaveLength(1)
    expect(icon.getAttribute('aria-hidden')).toBe('true')
    expect(icon.getAttribute('stroke')).toBe('currentColor')
    expect(icon.getAttribute('width')).toBe('14')
    expect(icon.getAttribute('height')).toBe('14')
    expect(trigger.firstElementChild?.className).toContain('size-4')
    expect(icon.parentElement).toBe(trigger.firstElementChild)
    expect(row).not.toBeNull()

    expect(
      [...(row?.children ?? [])].map((node) => {
        return node.tagName
      }),
    ).toEqual(['BUTTON', 'BUTTON', 'BUTTON', 'BUTTON'])

    expect(row?.className).toContain('grid-cols-2')
  })

  it('shows the name and current value in every settings row tooltip', async () => {
    render(<SettingsRow />)

    const expected = [
      { ariaName: 'Duration 5s', tooltipText: 'Duration: 5s' },
      { ariaName: 'Aspect ratio 16:9', tooltipText: 'Aspect: 16:9' },
      { ariaName: 'Resolution 1080p', tooltipText: 'Resolution: 1080p' },
      { ariaName: 'Quality: High', tooltipText: 'Quality: High' },
    ]

    for (const entry of expected) {
      const trigger = required(screen.getByRole('button', { name: entry.ariaName }), entry.ariaName)

      fireEvent.focus(trigger)

      expect((await screen.findByRole('tooltip')).textContent).toBe(entry.tooltipText)

      fireEvent.blur(trigger)

      await waitFor(() => {
        expect(screen.queryByRole('tooltip')).toBeNull()
      })
    }
  })

  it('keeps the Low and High choices and updates the selected quality', async () => {
    render(<SettingsRow />)

    fireEvent.click(screen.getByRole('button', { name: 'Quality: High' }))

    const group = await screen.findByRole('radiogroup', { name: 'Quality' })

    expect(
      within(group)
        .getAllByRole('radio')
        .map((row) => {
          return row.querySelector('[class~="text-sm/5"]')?.textContent ?? ''
        }),
    ).toEqual(['Low', 'High'])

    fireEvent.click(within(group).getByRole('radio', { name: 'Low' }))

    await waitFor(() => {
      expect(useGeneratorStore.getState().quality).toBe('low')
    })

    const trigger = required(
      screen.getByRole('button', { name: 'Quality: Low' }),
      'updated video quality trigger',
    )

    expect(trigger.textContent).toBe('Low')
    expect(trigger.querySelector('svg.lucide-sparkles')).not.toBeNull()
  })
})
