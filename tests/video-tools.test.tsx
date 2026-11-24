// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { MattingPopover } from '@/features/tools/matting-popover'
import { ALL_ENABLED_TOOLS } from '@/features/tools/tool-menu-items'
import { ToolsMenu } from '@/features/tools/tools-menu'
import { upscaleSourceSize } from '@/features/tools/upscale-action'
import { UpscalePanel } from '@/features/tools/upscale-panel'
import { videoItem } from '@/lib/feed/output-items'

import { record } from './helpers/history-records'

const SOURCE: ToolAvailabilityEntry = {
  role: 'upscale_video',
  engine: 'builtin',
  provider: null,
  endpointId: null,
  modelId: 'realesr-x4v3',
  title: 'realesr-x4v3',
  kind: 'video',
  maskMax: 0,
  tier: 'fast',
  installed: true,
  minFreeMemoryMb: 2048,
  sizeBytes: 4_535_150,
}

const MATTING: ToolAvailabilityEntry = {
  ...SOURCE,
  role: 'remove_background_video',
  modelId: 'u2net',
  title: 'u2net',
}

function videoCard() {
  return videoItem({
    ...record({ id: 'video-1', createdAt: '2026-11-20T10:00:00.000Z' }),
    output: { video: 'video-1.mp4', width: 320, height: 240, durationSec: 1 },
  })
}

afterEach(cleanup)

describe('video tools', () => {
  it('shows only upscale, background removal and smooth motion in the video menu', () => {
    render(<ToolsMenu isVideo availability={ALL_ENABLED_TOOLS} onSelect={vi.fn()} />)

    const labels = screen.getAllByRole('menuitem').map((item) => {
      return item.textContent
    })

    expect(labels).toEqual(['Upscale', 'Remove background', 'Smooth motion'])
  })
})

describe('video tool panels', () => {
  it('sizes a video target from the card output', () => {
    expect(upscaleSourceSize(videoCard())).toEqual({ width: 320, height: 240 })

    render(
      <UpscalePanel
        item={videoCard()}
        sources={[SOURCE]}
        isRunning={false}
        progress={null}
        onCancel={vi.fn()}
        onClose={vi.fn()}
        onRun={vi.fn()}
        onDownload={vi.fn()}
      />,
    )

    expect(screen.getByText('Result 640 × 480')).toBeTruthy()
  })

  it('cancels a running video upscale', () => {
    const onCancel = vi.fn()

    render(
      <UpscalePanel
        item={videoCard()}
        sources={[SOURCE]}
        isRunning
        progress={42}
        onCancel={onCancel}
        onClose={vi.fn()}
        onRun={vi.fn()}
        onDownload={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('previews the matting result as a video without the image refine action', () => {
    render(
      <MattingPopover
        kind="video"
        item={videoCard()}
        sources={[MATTING]}
        source={MATTING}
        edge="soft"
        isRunning={false}
        progress={null}
        versionId="version-1"
        stamp={1}
        onSourceChange={vi.fn()}
        onEdgeChange={vi.fn()}
        onDownload={vi.fn()}
        onRun={vi.fn()}
        onCancel={vi.fn()}
        onClose={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('Background removed video')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Refine' })).toBeNull()
  })
})
