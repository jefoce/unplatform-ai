import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { EditStack } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { useMattingRequestStore } from '@/features/tools/matting-request'
import { startToolRun, trackToolRun } from '@/features/tools/tool-run'
import { useUpscaleRequestStore } from '@/features/tools/upscale-request'
import { getEditStack } from '@/lib/api/edits'
import { createTool, getTool } from '@/lib/api/tools'

vi.mock('@/lib/api/tools', () => {
  return { createTool: vi.fn(), getTool: vi.fn() }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: vi.fn(async () => {}) }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: vi.fn(async () => {}) }
})

vi.mock('swr', () => {
  return { mutate: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/edits', () => {
  return { getEditStack: vi.fn() }
})

function toolRecord(status: ToolRecord['status']): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'tool-one',
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
    fromVersionId: null,
    inputs: { scale: 2 },
    outputs: [],
    status,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }
}

function savedStack(): EditStack {
  return {
    recordId: 'record-one',
    coverId: 'version-one',
    versions: [
      {
        id: 'version-one',
        parentId: null,
        toolId: 'tool-one',
        file: 'edits/record-one/version-one',
        width: 1024,
        height: 1024,
        hasAlpha: false,
        label: 'Upscale 2x',
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    ],
  }
}

function body(): ToolCreateBody {
  return {
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
    fromVersionId: null,
    inputs: { scale: 2, modelId: 'realesrgan' },
  }
}

describe('trackToolRun', () => {
  beforeEach(() => {
    vi.mocked(getTool).mockReset()
    vi.mocked(createTool).mockReset()
    useHistoryVersionStore.setState({ viewed: null })
    useHistoryViewerStore.setState({ selectedId: null })
    useUpscaleRequestStore.setState({ outputId: null })
    useMattingRequestStore.setState({ outputId: null })
    useMaskEditorStore.setState({ request: null })
    vi.mocked(getEditStack).mockReset()
    vi.mocked(getEditStack).mockResolvedValue(savedStack())
  })

  it('calls onComplete once when the run finishes', async () => {
    vi.mocked(createTool).mockResolvedValue(toolRecord('queued'))
    vi.mocked(getTool).mockResolvedValueOnce(toolRecord('running'))
    vi.mocked(getTool).mockResolvedValue(toolRecord('completed'))

    const tool = await startToolRun(body())
    const onComplete = vi.fn()

    const finishing = trackToolRun(tool.id).onComplete(onComplete)

    await finishing

    await new Promise((resolve) => {
      setTimeout(resolve, 1200)
    })

    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('selects the new version when the record is open in the stage', async () => {
    vi.mocked(createTool).mockResolvedValue(toolRecord('queued'))
    vi.mocked(getTool).mockResolvedValue(toolRecord('completed'))
    useHistoryViewerStore.setState({ selectedId: 'record-one' })

    const tool = await startToolRun(body())

    await trackToolRun(tool.id).onComplete()

    expect(useHistoryVersionStore.getState().viewed).toEqual({
      recordId: 'record-one',
      versionId: 'version-one',
    })
  })

  it('leaves the stage untouched when another record fills it', async () => {
    vi.mocked(createTool).mockResolvedValue(toolRecord('queued'))
    vi.mocked(getTool).mockResolvedValue(toolRecord('completed'))
    useHistoryViewerStore.setState({ selectedId: 'record-two' })
    useUpscaleRequestStore.getState().request('output-one')
    useMattingRequestStore.getState().request('output-one')

    useMaskEditorStore.getState().open({
      recordId: null,
      versionId: null,
      uploadId: 'upload-one',
      src: 'uploads/upload-one',
      width: 1024,
      height: 1024,
    })

    const tool = await startToolRun(body())

    await trackToolRun(tool.id).onComplete()

    expect(useHistoryVersionStore.getState().viewed).toBeNull()
    expect(getEditStack).not.toHaveBeenCalled()
    expect(useUpscaleRequestStore.getState().outputId).toBe('output-one')
    expect(useMattingRequestStore.getState().outputId).toBe('output-one')
    expect(useMaskEditorStore.getState().request?.uploadId).toBe('upload-one')
  })
})
