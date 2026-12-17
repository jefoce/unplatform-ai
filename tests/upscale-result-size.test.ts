// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ENCODER_MAX_SIDE_PX } from '@/core/constants'
import {
  TOOL_ENCODER_LIMIT_REASON,
  TOOL_PIXEL_LIMIT_REASON,
  upscaleTargetState,
} from '@/core/edits/tool-availability'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { panelStateFor } from '@/features/tools/panels/upscale-panel-state'
import { assertToolAvailable } from '@/server/tools/availability'

const stacks = vi.hoisted(() => {
  const state: { stack: EditStack | null } = { stack: null }

  return {
    state,
    read: async () => {
      return state.stack
    },
  }
})

vi.mock('@/server/repos/edit-stacks', () => {
  return { readEditStack: stacks.read }
})

function version(width: number, height: number): EditVersion {
  return {
    id: 'v1',
    parentId: null,
    toolId: 'original',
    file: 'edits/record/v1.png',
    width,
    height,
    hasAlpha: false,
    label: 'Original',
    createdAt: '2026-12-09T20:48:00.000Z',
    status: 'completed',
  }
}

function stackOf(selected: EditVersion): EditStack {
  return { recordId: 'record-1', coverId: selected.id, versions: [selected] }
}

beforeEach(() => {
  stacks.state.stack = null
})

describe('upscale result size', () => {
  it('keeps the encoder cap in shared constants', () => {
    expect(ENCODER_MAX_SIDE_PX).toBe(65_535)
  })

  it('disables a scale a larger source in the selection cannot reach', () => {
    const state = panelStateFor({
      isVideo: false,
      scale: 4,
      option: null,
      source: null,
      sourceSizes: [
        { width: 1024, height: 1024 },
        { width: 9000, height: 9000 },
      ],
    })

    const target = state.targets.find((candidate) => {
      return candidate.scale === 4
    })

    expect(target).toEqual({ scale: 4, enabled: false, reason: TOOL_PIXEL_LIMIT_REASON })
    expect(state.resultSizes).toEqual([])
    expect(state.isDisabled).toBe(true)
  })

  it('marks a scale that crosses the encoder side limit', () => {
    const target = upscaleTargetState({
      size: { width: 40_000, height: 100 },
      scale: 2,
      media: 'image',
    })

    expect(target).toEqual({ scale: 2, enabled: false, reason: TOOL_ENCODER_LIMIT_REASON })
  })

  it('rejects an encoder-side upscale the run cannot save', async () => {
    const selected = version(30_000, 100)

    stacks.state.stack = stackOf(selected)

    await expect(
      assertToolAvailable({
        kind: 'upscale',
        recordId: 'record-1',
        versionId: selected.id,
        isVideo: false,
        scale: 4,
      }),
    ).rejects.toThrow(TOOL_ENCODER_LIMIT_REASON)
  })

  it('rejects an upscale over the pixel cap', async () => {
    const selected = version(16_384, 4096)

    stacks.state.stack = stackOf(selected)

    await expect(
      assertToolAvailable({
        kind: 'upscale',
        recordId: 'record-1',
        versionId: selected.id,
        isVideo: false,
        scale: 4,
      }),
    ).rejects.toThrow(TOOL_PIXEL_LIMIT_REASON)
  })
})
