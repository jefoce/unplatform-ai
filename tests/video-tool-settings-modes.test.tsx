// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { VideoToolSettings } from '@/features/generator/panel/VideoToolSettings'
import type { ToolSources } from '@/features/tools/use-tool-sources'

import {
  enterTool,
  entryOf,
  ResizeObserverStub,
  sourcesOf,
} from './helpers/video-tool-settings-fixture'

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

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  sourceState.current = sourcesOf({})
  useVideoToolModeStore.setState({ optionValuesBySource: {}, sourceByTool: {} })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows the upscale scale for a custom engine', () => {
  const engine = entryOf({
    modelId: 'core-upscale-image-3b',
    title: 'SeedVR2 3B Image Upscale',
    toolOptions: [{ name: 'upscale.scale', kind: 'choice', choices: ['x2', 'x4'], default: 'x2' }],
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

it('shows blur strength and focus sliders in the blur chip popover', () => {
  sourceState.current = sourcesOf({})
  enterTool('blur_background')

  render(<VideoToolSettings toolKind="blur_background" />)

  const chip = screen.getByRole('button', { name: 'Blur: 50 · Focus Auto' })

  expect(chip.querySelector('svg')).not.toBeNull()
  fireEvent.click(chip)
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

  const chip = screen.getByRole('button', { name: 'Blur: 20 · Focus Auto' })

  expect(chip.textContent).toBe('20 · Focus Auto')
  expect(chip.firstElementChild?.querySelector('svg')).not.toBeNull()
  fireEvent.click(chip)
  expect(screen.getByRole('slider', { name: 'Blur' }).getAttribute('aria-valuemax')).toBe('80')
  expect(screen.getByRole('slider', { name: 'Blur' }).getAttribute('aria-valuenow')).toBe('20')
  expect(screen.getByRole('slider', { name: 'Focus' }).getAttribute('aria-valuemax')).toBe('80')
  expect(screen.getByRole('slider', { name: 'Focus' }).getAttribute('aria-valuenow')).toBe('30')
})

it('shows depth detail and invert choices with the full depth label in the tooltip', async () => {
  sourceState.current = sourcesOf({})
  enterTool('depth_map')

  render(<VideoToolSettings toolKind="depth_map" />)

  const detailChip = screen.getByRole('button', { name: 'Detail: Standard' })

  expect(detailChip.textContent).toBe('Fast')
  fireEvent.click(detailChip)
  fireEvent.click(screen.getByRole('radio', { name: 'High' }))

  expect(useVideoToolModeStore.getState().inputs).toEqual({ invert: false, detail: 'high' })

  const depthChip = screen.getByRole('button', { name: 'Depth: Near bright' })

  expect(depthChip.textContent).toBe('Bright')
  fireEvent.focus(depthChip)
  expect((await screen.findByRole('tooltip')).textContent).toBe('Depth: Near bright')
  fireEvent.blur(depthChip)
  fireEvent.click(depthChip)
  fireEvent.click(screen.getByRole('radio', { name: 'Near dark' }))

  expect(useVideoToolModeStore.getState().inputs).toEqual({ invert: true, detail: 'high' })
  expect(screen.getByRole('button', { name: 'Depth: Near dark' }).textContent).toBe('Dark')
})

it('shortens the depth model chip label while keeping the full name in the picker', () => {
  const engine = entryOf({
    role: 'depth_map',
    kind: 'video',
    engine: 'builtin',
    endpointId: null,
    modelId: 'depth-anything-3-small',
    title: 'Depth Anything V3 Small',
    tier: null,
  })

  sourceState.current = sourcesOf({ depthSources: [engine] })
  enterTool('depth_map')

  act(() => {
    useVideoToolModeStore.getState().setSource(engine)
  })

  render(<VideoToolSettings toolKind="depth_map" />)

  const chip = screen.getByRole('button', { name: 'Tool model' })

  expect(chip.textContent).toBe('Depth')
  expect(chip.getAttribute('title')).toBe('Depth Anything V3 Small')

  fireEvent.click(chip)

  expect(screen.getByRole('radio', { name: /Depth Anything V3 Small/ })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Detail: Standard' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Depth: Near bright' })).toBeTruthy()
})

it('shortens a custom model chip label while keeping the full name in the picker', async () => {
  const engine = entryOf({
    role: 'upscale',
    kind: 'video',
    modelId: 'core-upscale-video',
    title: 'SeedVR2 Video Upscale',
  })

  sourceState.current = sourcesOf({ upscaleSources: [engine] })
  enterTool('upscale')

  act(() => {
    useVideoToolModeStore.getState().setSource(engine)
  })

  render(<VideoToolSettings toolKind="upscale" />)

  const chip = screen.getByRole('button', { name: 'Tool model' })

  expect(chip.textContent).toBe('SeedVR2')
  expect(chip.getAttribute('title')).toBe('SeedVR2 Video Upscale')

  fireEvent.focus(chip)

  expect((await screen.findByRole('tooltip')).textContent).toBe('Tool model: SeedVR2 Video Upscale')

  fireEvent.click(chip)

  expect(screen.getByRole('radio', { name: /SeedVR2 Video Upscale/ })).toBeTruthy()
})
