// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UpscaleTargetState } from '@/core/edits/tool-availability'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import type { UpscaleResultSize } from '@/core/tools/upscale/result-size'
import { MattingPopover } from '@/features/tools/matting-popover'
import { ALL_ENABLED_TOOLS } from '@/features/tools/tool-menu-items'
import { ToolsMenu } from '@/features/tools/tools-menu'
import { upscaleSourceSize } from '@/features/tools/upscale-action'
import { UpscalePanel } from '@/features/tools/upscale-panel'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'
import { videoItem } from '@/lib/feed/output-items'

import { record } from './helpers/history-records'
import { VIDEO_MENU_LABELS } from './helpers/tool-menu-labels'

function downloadStub(): ToolModelDownload {
  return {
    isDialogOpen: false,
    isDownloading: false,
    models: [],
    check: vi.fn(),
    openFor: vi.fn(),
    close: vi.fn(),
    confirm: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
  }
}

const SOURCE: ToolAvailabilityEntry = {
  role: 'upscale_video',
  engine: 'builtin',
  endpointId: null,
  modelId: 'realesr-x4v3',
  title: 'realesr-x4v3',
  kind: 'video',
  maskMax: 0,
  priceUsd: null,
  tier: 'fast',
  installed: true,
  outdated: false,
  minFreeMemoryMb: 2048,
  sizeBytes: 4_535_150,
  toolOptions: [],
  restore: null,
  fps: null,
}

const MATTING: ToolAvailabilityEntry = {
  ...SOURCE,
  role: 'remove_background_video',
  modelId: 'u2net',
  title: 'u2net',
}

interface UpscaleHookState {
  sources: ToolAvailabilityEntry[]
  role: ToolRole
  defaultModelId: string
  sourceId: string | null
  setSourceId: (value: string) => void
  selectedScale: 2 | 4
  targets: UpscaleTargetState[]
  isTargetVisible: boolean
  extraOptions: []
  optionValues: Record<string, never>
  handleOptionChange: () => void
  resultSize: { width: number; height: number }
  resultSizes: UpscaleResultSize[]
  isRunning: boolean
  isDisabled: boolean
  handleSelectScale: (value: string) => void
  handleRun: () => void
  handleDownload: (modelId: string) => void
  handleCancel: () => void
  download: ToolModelDownload
  upscale: {
    isRunning: boolean
    progress: number | null
    isDialogOpen: boolean
    dialogModelId: string | null
    onDialogOpenChange: (isOpen: boolean) => void
    onModelReady: () => void
    run: () => void
    cancel: () => void
    openDownload: () => void
  }
}

const hook = vi.hoisted(() => {
  return {
    upscale: {} as UpscaleHookState,
    matting: {},
  }
})

vi.mock('@/features/tools/panels/use-upscale-panel', () => {
  return {
    useUpscalePanel: () => {
      return hook.upscale
    },
  }
})

vi.mock('@/features/tools/panels/use-matting-panel', () => {
  return {
    useMattingPanel: () => {
      return hook.matting
    },
  }
})

function videoCard() {
  return videoItem({
    ...record({ id: 'video-1', createdAt: '2026-11-20T10:00:00.000Z' }),
    output: { video: 'video-1.mp4', width: 320, height: 240, durationSec: 1 },
  })
}

function upscaleState(isRunning: boolean): UpscaleHookState {
  const upscale = {
    isRunning,
    progress: null,
    isDialogOpen: false,
    dialogModelId: null,
    onDialogOpenChange: vi.fn(),
    onModelReady: vi.fn(),
    run: vi.fn(),
    cancel: vi.fn(),
    openDownload: vi.fn(),
  }

  return {
    sources: [SOURCE],
    role: 'upscale_video',
    defaultModelId: 'realesr-x4v3',
    sourceId: null,
    setSourceId: vi.fn(),
    selectedScale: 2,
    targets: [
      { scale: 2, enabled: true, reason: null },
      { scale: 4, enabled: true, reason: null },
    ],
    isTargetVisible: true,
    extraOptions: [],
    optionValues: {},
    handleOptionChange: vi.fn(),
    resultSize: { width: 640, height: 480 },
    resultSizes: [{ width: 640, height: 480, cappedFrom: null }],
    isRunning,
    isDisabled: isRunning,
    handleSelectScale: vi.fn(),
    handleRun: vi.fn(),
    handleDownload: vi.fn(),
    download: downloadStub(),
    handleCancel: () => {
      upscale.cancel()
    },
    upscale,
  }
}

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('video tools', () => {
  it('shows the video tools and Depth map in the video menu', () => {
    render(<ToolsMenu isVideo availability={ALL_ENABLED_TOOLS} onSelect={vi.fn()} />)

    const labels = screen.getAllByRole('menuitem').map((item) => {
      return item.textContent
    })

    expect(labels).toEqual(VIDEO_MENU_LABELS)
  })
})

describe('video tool panels', () => {
  it('sizes a video target from the card output', () => {
    expect(upscaleSourceSize(videoCard())).toEqual({ width: 320, height: 240 })

    hook.upscale = upscaleState(false)

    render(<UpscalePanel item={videoCard()} versionId={null} onClose={vi.fn()} />)

    expect(screen.getByText('Result 640 × 480')).toBeTruthy()
  })

  it('cancels a running video upscale', () => {
    hook.upscale = upscaleState(true)
    const cancel = vi.spyOn(hook.upscale.upscale, 'cancel')

    render(<UpscalePanel item={videoCard()} versionId={null} onClose={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(cancel).toHaveBeenCalledOnce()
  })

  it('shows the reason on a blocked upscale target', () => {
    hook.upscale = upscaleState(false)

    hook.upscale.targets = [
      { scale: 2, enabled: true, reason: null },
      { scale: 4, enabled: false, reason: 'Result would be too large' },
    ]

    render(<UpscalePanel item={videoCard()} versionId={null} onClose={vi.fn()} />)

    const blocked = screen.getByRole('radio', { name: /4x/ })

    expect((blocked as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Result would be too large')).toBeTruthy()
  })

  it('previews the matting result as a video without the image refine action', () => {
    hook.matting = {
      matting: {
        versionId: 'version-1',
        edge: 'soft',
        stamp: 1,
        progress: null,
        isRunning: false,
        isDialogOpen: false,
        dialogModelId: null,
        onDialogOpenChange: vi.fn(),
        onModelReady: vi.fn(),
        setEdge: vi.fn(),
        applyEdge: vi.fn(),
        cancel: vi.fn(),
        openDownload: vi.fn(),
      },
      role: 'remove_background_video',
      sources: [MATTING],
      source: MATTING,
      onSourceChange: vi.fn(),
      onEdgeChange: vi.fn(),
      onRun: vi.fn(),
      download: downloadStub(),
      extraOptions: [],
      optionValues: {},
      handleOptionChange: vi.fn(),
    }

    render(<MattingPopover item={videoCard()} versionId={null} onClose={vi.fn()} />)

    expect(document.querySelector('[data-matting-preview] video[controls]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Play video' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Refine' })).toBeNull()
  })
})
