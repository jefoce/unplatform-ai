// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { toolItemPreset } from '@/core/tools/tool-item-preset'
import { TOOL_APP_CLOSED_REASON, TOOL_STOPPED_MESSAGE } from '@/core/tools/tool-types'
import { toolPlaceholderStatusView } from '@/features/history/status/status-view'
import { toolPlaceholderItems } from '@/features/tools/tool-placeholder'
import { runEntries, runMeta } from '@/features/tools/tool-run'
import { toolRunById } from '@/features/tools/tool-run-status'
import { toolItemMeta } from '@/server/jobs/tool-item-build'

const RUN_ID = 'run-one'

function body(): ToolCreateBody {
  return {
    role: 'upscale',
    engine: 'builtin',
    source: { uploadId: 'upload-one' },
    fromVersionId: null,
    inputs: { scale: 4, modelId: 'realesrgan' },
    origin: { kind: 'tool', tool: 'upscale', options: {} },
    destination: 'new-item',
  }
}

function uploadRecord(status: ToolRecord['status']): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: RUN_ID,
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { uploadId: 'upload-one' },
    fromVersionId: null,
    inputs: { scale: 4 },
    outputs: [],
    status,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }
}

function setRun(status: ToolRecord['status'], isDone: boolean): void {
  runEntries.set(RUN_ID, { record: uploadRecord(status), error: null, isDone })
}

function placeholders(
  recordKind: 'image' | 'video',
  loaded: string[],
): ReturnType<typeof toolPlaceholderItems> {
  return toolPlaceholderItems({ recordKind, loadedRecordIds: new Set(loaded) })
}

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()

  runMeta.set(RUN_ID, {
    recordId: '',
    itemId: '',
    kind: 'upscale',
    label: 'Upscale',
    body: body(),
  })
})

describe('tool placeholder lifecycle', () => {
  it('shows one card from queue through saving, labelled by the tool and target', () => {
    setRun('queued', false)

    const queued = placeholders('image', [])

    expect(queued).toHaveLength(1)
    expect(queued[0]?.toolRunId).toBe(RUN_ID)
    expect(queued[0]?.modelTitle).toBe('Upscale 4x')
    expect(queued[0]?.thumbSrc).toContain('/api/thumbs/uploads/upload-one')
    expect(queued[0]?.canSelect).toBe(false)

    setRun('saving', false)

    expect(placeholders('image', [])).toHaveLength(1)
  })

  it('keeps one card until the completed record loads, then replaces it', () => {
    setRun('completed', true)

    expect(placeholders('image', [])).toHaveLength(1)
    expect(placeholders('image', [RUN_ID])).toHaveLength(0)
  })

  it('turns a failed run into a red card', () => {
    runEntries.set(RUN_ID, {
      record: null,
      error: new Error('The tool run failed'),
      isDone: true,
    })

    expect(placeholders('image', [])).toHaveLength(1)

    const run = toolRunById(RUN_ID)

    if (run === undefined) {
      throw new Error('missing run')
    }

    const view = toolPlaceholderStatusView({ run, label: 'Upscale 4x' })

    expect(view.tone).toBe('red')
    expect(view.error?.title).toBe('The tool run failed')
  })

  it('removes the card on cancel', () => {
    setRun('cancelled', true)

    expect(placeholders('image', [])).toHaveLength(0)
  })

  it('routes a video run to the video feed only', () => {
    runMeta.set(RUN_ID, {
      recordId: '',
      itemId: '',
      kind: 'upscale',
      label: 'Upscale',
      body: { ...body(), role: 'upscale_video' },
    })

    setRun('queued', false)

    expect(placeholders('video', [])).toHaveLength(1)
    expect(placeholders('image', [])).toHaveLength(0)
  })

  it('titles the new record like its placeholder, never Upload', () => {
    setRun('queued', false)

    const [item] = placeholders('image', [])
    const preset = toolItemPreset(uploadRecord('queued'))

    expect(preset.title).toBe(item?.modelTitle)
    expect(preset.title).not.toBe('Upload')
  })

  it('keeps one stopped placeholder for an interrupted run', () => {
    runEntries.set(RUN_ID, {
      record: { ...uploadRecord('cancelled'), reason: TOOL_APP_CLOSED_REASON },
      error: null,
      isDone: true,
    })

    expect(placeholders('image', [])).toHaveLength(1)

    const run = toolRunById(RUN_ID)

    if (run === undefined) {
      throw new Error('missing run')
    }

    const view = toolPlaceholderStatusView({ run, label: 'Upscale 4x' })

    expect(view.tone).toBe('red')
    expect(view.error?.title).toBe(TOOL_STOPPED_MESSAGE)
  })
})

describe('finished tool meta', () => {
  it('keeps the selected builtin model id', () => {
    const meta = toolItemMeta({
      record: { ...uploadRecord('completed'), inputs: { scale: 2, modelId: 'upscale-quality' } },
      source: null,
      upload: undefined,
      sourceVersionNumber: null,
    })

    expect(meta.modelId).toBe('upscale-quality')
  })
})
