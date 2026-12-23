// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { SettingsTrigger } from '@/features/generator/options/SettingsTrigger'
import type { VideoToolBar } from '@/features/generator/panel/use-video-tool-bar'
import { VideoToolMode } from '@/features/generator/panel/VideoToolMode'
import { VideoToolModel } from '@/features/generator/panel/VideoToolModel'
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

describe('video tool model chip', () => {
  const source: ToolAvailabilityEntry = {
    role: 'smooth_motion',
    engine: 'custom',
    endpointId: 'endpoint-one',
    badge: 'NVDA',
    modelId: 'sidecar.core-interpolate',
    title: 'FILM Frame Interpolation',
    kind: 'video',
    maskMax: 0,
    priceUsd: null,
    tier: null,
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  }

  it('shows the shortened model label and exposes the full name as a tooltip', () => {
    render(
      <VideoToolModel
        sources={[source]}
        source={source}
        onSelect={vi.fn()}
        onDownloadModels={vi.fn()}
      />,
    )

    const button = screen.getByRole('button', { name: 'Tool model' })

    expect(button.getAttribute('title')).toBe('FILM Frame Interpolation')
    expect(button.textContent).toContain('FILM')
    expect(button.textContent).not.toContain('Frame Interpolation')
    expect(button.firstElementChild?.querySelector('[data-endpoint-badge], svg')).not.toBeNull()
    expect(button.querySelector('.truncate')).not.toBeNull()
  })
})
