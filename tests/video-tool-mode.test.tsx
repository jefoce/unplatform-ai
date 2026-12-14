// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SettingsTrigger } from '@/features/generator/options/SettingsTrigger'
import type { VideoToolBar } from '@/features/generator/panel/use-video-tool-bar'
import { VideoToolMode } from '@/features/generator/panel/VideoToolMode'
import { Popover } from '@/ui/Popover'

function toolBar(): VideoToolBar {
  return {
    toolKind: 'smooth_motion',
    input: null,
    recordId: null,
    priceUsd: null,
    isDisabled: true,
    run: vi.fn(),
  }
}

afterEach(cleanup)

describe('video tool mode', () => {
  it('renders only the input slot', () => {
    const { container } = render(<VideoToolMode tool={toolBar()} />)

    expect(container.querySelector('[data-tool-bar-input]')).not.toBeNull()
    expect(container.querySelector('[data-model-chip]')).toBeNull()
    expect(container.querySelector('[data-tool-bar-primary]')).toBeNull()
  })
})

describe('settings trigger', () => {
  it('renders one equal-width control for a settings popover', () => {
    render(
      <Popover>
        <SettingsTrigger>Duration</SettingsTrigger>
      </Popover>,
    )

    const className = screen.getByRole('button', { name: 'Duration' }).className

    expect(className).toContain('flex-1')
    expect(className).not.toContain('justify-center')
    expect(className).not.toContain('shrink-0')
  })
})
