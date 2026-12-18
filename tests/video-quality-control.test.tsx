// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SettingsRow } from '@/features/generator/panel/SettingsRow'
import { useGeneratorStore } from '@/features/generator/store/store'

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
  it('shows the selected quality value inside the panel control', () => {
    render(<SettingsRow />)

    const trigger = screen.getByRole('button', { name: 'Quality: High' })
    const row = trigger.closest('[data-settings-row]')

    expect(trigger.textContent).toBe('Quality: High')
    expect(row).not.toBeNull()

    expect(
      [...(row?.children ?? [])].map((node) => {
        return node.tagName
      }),
    ).toEqual(['BUTTON', 'BUTTON', 'BUTTON', 'BUTTON'])

    expect(row?.className).toContain('grid-cols-2')
  })
})
