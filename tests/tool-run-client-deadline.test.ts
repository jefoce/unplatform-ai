import { mutate } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CUSTOM_IMAGE_MAX_WAIT_MS,
  CUSTOM_VIDEO_MAX_WAIT_MS,
  TOOL_RUN_POLL_MS,
} from '@/core/constants'
import type { EditStack } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { waitForRunVersion } from '@/features/tools/tool-run-version'
import { getEditStack } from '@/lib/api/edits'

vi.mock('swr', () => {
  return { mutate: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/edits', () => {
  return { getEditStack: vi.fn() }
})

const BASE = new Date('2026-01-01T00:00:00Z').getTime()

function toolRecord(role: ToolRecord['role']): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'tool-one',
    createdAt: now,
    updatedAt: now,
    role,
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one' },
    fromVersionId: null,
    inputs: { scale: 2 },
    status: 'completed',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

function savedStack(): EditStack {
  return {
    recordId: 'record-one',
    coverId: 'original',
    versions: [
      {
        id: 'original',
        parentId: null,
        toolId: 'original',
        file: 'images/original.png',
        width: 1024,
        height: 1024,
        hasAlpha: false,
        label: 'Original',
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    ],
  }
}

interface RunHandle {
  isSettled: () => boolean
  done: Promise<void>
}

function start(role: ToolRecord['role']): RunHandle {
  let isSettled = false

  const done = waitForRunVersion({ record: toolRecord(role), recordId: 'record-one' }).then(
    () => {
      isSettled = true
    },
    () => {
      isSettled = true
    },
  )

  return {
    isSettled: () => {
      return isSettled
    },
    done,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(BASE)
  vi.mocked(mutate).mockClear()
  vi.mocked(getEditStack).mockReset()
  vi.mocked(getEditStack).mockResolvedValue(savedStack())
})

afterEach(() => {
  vi.useRealTimers()
})

describe('client tool run deadline', () => {
  it('waits the video max for a video tool and the image max for an image tool', async () => {
    const video = start('smooth_motion')

    await vi.advanceTimersByTimeAsync(CUSTOM_IMAGE_MAX_WAIT_MS)

    expect(video.isSettled()).toBe(false)

    await vi.advanceTimersByTimeAsync(CUSTOM_VIDEO_MAX_WAIT_MS - CUSTOM_IMAGE_MAX_WAIT_MS)

    await video.done
    expect(video.isSettled()).toBe(true)

    const image = start('upscale')

    await vi.advanceTimersByTimeAsync(CUSTOM_IMAGE_MAX_WAIT_MS - TOOL_RUN_POLL_MS)

    expect(image.isSettled()).toBe(false)

    await vi.advanceTimersByTimeAsync(TOOL_RUN_POLL_MS)

    await image.done
    expect(image.isSettled()).toBe(true)
  })
})
