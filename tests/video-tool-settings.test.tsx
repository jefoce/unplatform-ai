// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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

it('resets the restore kind when a ComfyUI row follows a built-in row', () => {
  const denoise = entryOf({
    role: 'restore',
    engine: 'builtin',
    endpointId: null,
    modelId: 'denoise',
    title: 'Denoise',
    tier: 'denoise',
    kind: 'video',
  })

  const custom = entryOf({
    role: 'restore_video',
    kind: 'video',
    modelId: 'core-restore',
    title: 'SeedVR2 Detail Restore',
  })

  sourceState.current = sourcesOf({ restoreSources: [denoise, custom] })
  enterTool('restore')

  act(() => {
    useVideoToolModeStore.getState().setSource(denoise)
  })

  render(<VideoToolSettings toolKind="restore" />)

  fireEvent.click(screen.getByRole('button', { name: 'Tool model' }))
  fireEvent.click(screen.getByRole('radio', { name: /Denoise/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Tool model' }))
  fireEvent.click(screen.getByRole('radio', { name: /SeedVR2 Detail Restore/ }))

  expect(useVideoToolModeStore.getState().inputs).toEqual({ kind: 'faces' })
})
