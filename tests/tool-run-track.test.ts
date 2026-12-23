import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { EditStack } from '@/core/schemas/edit-stack'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { startToolRun } from '@/features/tools/tool-run'
import { trackToolRun } from '@/features/tools/tool-run-track'
import { getEditStack } from '@/lib/api/edits'
import { createTool, getTool } from '@/lib/api/tools'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'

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

vi.mock('sonner', () => {
  return { toast: { info: vi.fn() } }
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
    useMaskEditorStore.setState({ request: null })
    vi.mocked(getEditStack).mockReset()
    vi.mocked(getEditStack).mockResolvedValue(savedStack())
    vi.mocked(toast.info).mockReset()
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

  it('toasts when the faces run finds no face', async () => {
    vi.mocked(createTool).mockResolvedValue(toolRecord('queued'))
    vi.mocked(getTool).mockResolvedValue({ ...toolRecord('completed'), outcome: 'no-faces' })

    const tool = await startToolRun(body())

    await trackToolRun(tool.id).onComplete()

    expect(toast.info).toHaveBeenCalledWith('No faces found in this image.')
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

  it('resolves before the feed refresh finishes', async () => {
    vi.mocked(createTool).mockResolvedValue(toolRecord('queued'))
    vi.mocked(refreshHistoryFeeds).mockReturnValueOnce(new Promise<void>(() => {}))

    const tool = await startToolRun(body())

    expect(tool.id).toBe('tool-one')
  })

  it('leaves the stage untouched when another record fills it', async () => {
    vi.mocked(createTool).mockResolvedValue(toolRecord('queued'))
    vi.mocked(getTool).mockResolvedValue(toolRecord('completed'))
    useHistoryViewerStore.setState({ selectedId: 'record-two' })

    useMaskEditorStore.getState().open({
      recordId: null,
      versionId: null,
      uploadId: 'upload-one',
      src: 'uploads/upload-one',
      width: 1024,
      height: 1024,
      hasAlpha: false,
    })

    const tool = await startToolRun(body())

    await trackToolRun(tool.id).onComplete()

    expect(useHistoryVersionStore.getState().viewed).toBeNull()
    expect(getEditStack).not.toHaveBeenCalled()
    expect(useMaskEditorStore.getState().request?.uploadId).toBe('upload-one')
  })
})
