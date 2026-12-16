// @vitest-environment jsdom

/* eslint-disable max-lines, max-lines-per-function -- the settings cases share one source mock and store reset */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { VideoToolSettings } from '@/features/generator/panel/VideoToolSettings'
import type { ToolSources } from '@/features/tools/use-tool-sources'

const sourceState = vi.hoisted(() => {
  return { current: null as ToolSources | null }
})

vi.mock('@/features/tools/use-tool-sources', () => {
  return {
    useToolSources: () => {
      return sourceState.current
    },
  }
})

vi.mock('@/features/tools/use-tool-model-download', () => {
  return {
    useToolModelDownload: () => {
      return { check: vi.fn(), openFor: vi.fn(), isDownloading: false }
    },
  }
})

vi.mock('@/lib/api/models', () => {
  return {
    listBuiltinModels: vi.fn(async () => {
      return [
        {
          id: 'gfpgan-1-4',
          toolRole: null,
          title: 'GFPGAN 1.4',
          tier: 'faces',
          floor: 4096,
          license: { id: 'mit', url: 'https://spdx.org/licenses/mit.html' },
          licenseNotice: null,
          state: 'installed',
          bytesOnDisk: 512 * 1024 * 1024,
          totalBytes: 512 * 1024 * 1024,
          error: null,
          errorKind: null,
        },
        {
          id: 'nafnet-sidd',
          toolRole: null,
          title: 'NAFNet',
          tier: 'denoise',
          floor: 4096,
          license: { id: 'mit', url: 'https://spdx.org/licenses/mit.html' },
          licenseNotice: null,
          state: 'absent',
          bytesOnDisk: 0,
          totalBytes: 64 * 1024 * 1024,
          error: null,
          errorKind: null,
        },
        {
          id: 'ddcolor-tiny',
          toolRole: null,
          title: 'DDColor',
          tier: 'colorize',
          floor: 4096,
          license: { id: 'mit', url: 'https://spdx.org/licenses/mit.html' },
          licenseNotice: null,
          state: 'absent',
          bytesOnDisk: 0,
          totalBytes: 32 * 1024 * 1024,
          error: null,
          errorKind: null,
        },
      ]
    }),
  }
})

class ResizeObserverStub {
  observe() {}

  unobserve() {}

  disconnect() {}
}

function entryOf(overrides: Partial<ToolAvailabilityEntry>): ToolAvailabilityEntry {
  return {
    role: 'upscale',
    engine: 'custom',
    endpointId: 'endpoint-one',
    modelId: 'seedvr2-3b',
    title: 'SeedVR2 3B',
    kind: 'image',
    maskMax: 0,
    priceUsd: null,
    tier: null,
    installed: true,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
    ...overrides,
  }
}

function sourcesOf(overrides: Partial<ToolSources>): ToolSources {
  return {
    isLoading: false,
    upscaleSources: [],
    mattingSources: [],
    segmentSources: [],
    restoreSources: [],
    blurSources: [],
    smoothSources: [],
    depthSources: [],
    cleanUpSources: [],
    ...overrides,
  }
}

function enterTool(toolKind: 'restore' | 'upscale' | 'blur_background' | 'depth_map'): void {
  const store = useVideoToolModeStore.getState()

  act(() => {
    store.exit()
    store.enter(toolKind)
  })
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  sourceState.current = sourcesOf({})
  useVideoToolModeStore.setState({ optionValuesBySource: {}, sourceByTool: {} })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('video tool settings', () => {
  it('shows the restore picker groups and no separate mode chip', async () => {
    const engine = entryOf({
      role: 'restore_video',
      kind: 'video',
      modelId: 'core-restore',
      title: 'SeedVR2 Detail Restore',
      toolOptions: [
        {
          name: 'restore.quality',
          kind: 'choice',
          label: 'Quality',
          choices: ['fast', 'high'],
          default: 'fast',
        },
      ],
    })

    sourceState.current = sourcesOf({ restoreSources: [engine] })
    enterTool('restore')

    act(() => {
      useVideoToolModeStore.getState().setSource(engine)
    })

    render(<VideoToolSettings toolKind="restore" />)

    expect(screen.getByRole('button', { name: 'Tool model' }).textContent).toContain(
      'SeedVR2 Detail Restore',
    )

    expect(screen.queryByRole('button', { name: /^Restore:/ })).toBeNull()

    const quality = screen.getByRole('radiogroup', { name: 'Quality' })
    const fast = within(quality).getByRole('radio', { name: 'fast' })
    const high = within(quality).getByRole('radio', { name: 'high' })

    expect(fast.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(high)
    expect(high.getAttribute('aria-checked')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Tool model' }))
    expect(screen.getByText('Built in')).toBeTruthy()
    expect(screen.getByText('ComfyUI')).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Faces/ })).toBeTruthy()
    expect(await screen.findByText('Installed')).toBeTruthy()
    expect(screen.getByText('Download 64 MB')).toBeTruthy()
    expect(screen.getByRole('radio', { name: /SeedVR2 Detail Restore/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /Denoise/ }))

    expect(useVideoToolModeStore.getState().inputs).toEqual({ kind: 'denoise' })

    expect(useVideoToolModeStore.getState().source).toMatchObject({
      engine: 'builtin',
      tier: 'denoise',
    })

    expect(screen.queryByRole('radiogroup', { name: 'Quality' })).toBeNull()
  })

  it('patches the restore kind when a built-in tier is picked', () => {
    const faces = entryOf({
      role: 'restore',
      engine: 'builtin',
      endpointId: null,
      modelId: 'faces',
      title: 'Faces',
      tier: 'faces',
      kind: 'video',
    })

    const denoise = entryOf({
      role: 'restore',
      engine: 'builtin',
      endpointId: null,
      modelId: 'denoise',
      title: 'Denoise',
      tier: 'denoise',
      kind: 'video',
    })

    const colorize = entryOf({
      role: 'restore',
      engine: 'builtin',
      endpointId: null,
      modelId: 'colorize',
      title: 'Colorize',
      tier: 'colorize',
      kind: 'video',
    })

    sourceState.current = sourcesOf({ restoreSources: [faces, denoise, colorize] })
    enterTool('restore')

    act(() => {
      useVideoToolModeStore.getState().setSource(faces)
    })

    render(<VideoToolSettings toolKind="restore" />)

    fireEvent.click(screen.getByRole('button', { name: 'Tool model' }))
    fireEvent.click(screen.getByRole('radio', { name: /Denoise/ }))

    expect(useVideoToolModeStore.getState().inputs).toEqual({ kind: 'denoise' })

    fireEvent.click(screen.getByRole('button', { name: 'Tool model' }))
    fireEvent.click(screen.getByRole('radio', { name: /Colorize/ }))

    expect(useVideoToolModeStore.getState().inputs).toEqual({ kind: 'colorize' })
  })

  it('shows the upscale scale for a custom engine', () => {
    const engine = entryOf({
      modelId: 'core-upscale-image-3b',
      title: 'SeedVR2 3B Image Upscale',
      toolOptions: [
        { name: 'upscale.scale', kind: 'choice', choices: ['x2', 'x4'], default: 'x2' },
      ],
    })

    sourceState.current = sourcesOf({ upscaleSources: [engine] })
    enterTool('upscale')

    act(() => {
      useVideoToolModeStore.getState().setSource(engine)
    })

    render(<VideoToolSettings toolKind="upscale" />)

    fireEvent.click(screen.getByRole('button', { name: 'Target: 2x' }))
    fireEvent.click(screen.getByRole('radio', { name: '4x' }))

    expect(useVideoToolModeStore.getState().inputs).toEqual({ scale: 4 })
  })

  it('shows blur strength and focus sliders', () => {
    sourceState.current = sourcesOf({})
    enterTool('blur_background')

    render(<VideoToolSettings toolKind="blur_background" />)

    expect(screen.getByRole('slider', { name: 'Blur' })).toBeTruthy()
    expect(screen.getByRole('slider', { name: 'Focus' })).toBeTruthy()
  })

  it('uses a custom blur engine range and default', () => {
    const engine = entryOf({
      role: 'blur_background',
      kind: 'video',
      modelId: 'blur-custom',
      title: 'Custom Blur',
      toolOptions: [
        {
          name: 'blur_background.strength',
          kind: 'number',
          min: 0,
          max: 80,
          step: 2,
          default: 20,
        },
        {
          name: 'focus',
          kind: 'number',
          min: 10,
          max: 80,
          step: 1,
          default: 30,
        },
      ],
    })

    sourceState.current = sourcesOf({ blurSources: [engine] })
    enterTool('blur_background')

    act(() => {
      useVideoToolModeStore.getState().setSource(engine)
    })

    render(<VideoToolSettings toolKind="blur_background" />)

    expect(screen.getByRole('slider', { name: 'Blur' }).getAttribute('aria-valuemax')).toBe('80')
    expect(screen.getByRole('slider', { name: 'Blur' }).getAttribute('aria-valuenow')).toBe('20')
    expect(screen.getByRole('slider', { name: 'Focus' }).getAttribute('aria-valuemax')).toBe('80')
    expect(screen.getByRole('slider', { name: 'Focus' }).getAttribute('aria-valuenow')).toBe('30')
  })

  it('shows depth detail and invert choices', () => {
    sourceState.current = sourcesOf({})
    enterTool('depth_map')

    render(<VideoToolSettings toolKind="depth_map" />)

    fireEvent.click(screen.getByRole('button', { name: 'Detail: Standard' }))
    fireEvent.click(screen.getByRole('radio', { name: 'High' }))

    expect(useVideoToolModeStore.getState().inputs).toEqual({ invert: false, detail: 'high' })

    fireEvent.click(screen.getByRole('button', { name: 'Depth: Near bright' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Near dark' }))

    expect(useVideoToolModeStore.getState().inputs).toEqual({ invert: true, detail: 'high' })
  })
})
