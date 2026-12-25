import { beforeEach, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { useEditorStore } from '@/features/editor/editor-store'
import {
  clipRunKey,
  useClipRunStore,
  useClipToolModeStore,
} from '@/features/editor/tools/clip-tool-store'
import { runClipTool, type ToolClip } from '@/features/editor/tools/run-clip-tool'
import { runEntries, runMeta } from '@/features/tools/tool-run'
import { cancelToolRun } from '@/features/tools/tool-run-status'
import { cancelTool, createTool, getTool, removeTool } from '@/lib/api/tools'

import { deferred } from './helpers/deferred'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

vi.mock('sonner', () => {
  return { toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }
})

vi.mock('@/lib/api/tools', () => {
  return {
    cancelTool: vi.fn(),
    createTool: vi.fn(),
    getTool: vi.fn(),
    listTools: vi.fn(),
    removeTool: vi.fn(),
  }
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

const TOOL = 'remove_background'
const CLIP = clip({ id: 'one' }) as ToolClip
const KEY = clipRunKey(project([]).id, 'one')

function recordOf(id: string): ToolRecord {
  return {
    id,
    createdAt: '',
    updatedAt: '',
    role: 'remove_background_video',
    engine: 'builtin',
    source: { uploadId: 'a' },
    inputs: {},
    outputs: [],
    status: 'running',
  } as unknown as ToolRecord
}

beforeEach(() => {
  vi.clearAllMocks()
  runEntries.clear()
  runMeta.clear()
  useClipRunStore.setState({ runs: {} })
  useClipToolModeStore.getState().enter(TOOL)
  useEditorStore.getState().load(project([CLIP]))
  vi.mocked(createTool).mockResolvedValue(recordOf('run'))
  vi.mocked(getTool).mockResolvedValue(recordOf('run'))
  vi.mocked(cancelTool).mockResolvedValue('cancelled')
})

it('frees the clip after a cancel, so the next tool can start', async () => {
  const run = runClipTool(CLIP, TOOL)

  await vi.waitFor(() => {
    expect(useClipRunStore.getState().runs[KEY]?.runId).toBe('run')
  })

  await cancelToolRun('run')
  await run
  expect(useClipRunStore.getState().runs).toEqual({})
  // The record on the server stays, as after every cancel.
  expect(removeTool).not.toHaveBeenCalled()

  vi.mocked(createTool).mockResolvedValue(recordOf('next'))
  void runClipTool(CLIP, TOOL)

  await vi.waitFor(() => {
    expect(useClipRunStore.getState().runs[KEY]?.runId).toBe('next')
  })
})

it('frees the clip after a cancel that came before the start was answered', async () => {
  const answer = deferred<ToolRecord>()

  vi.mocked(createTool).mockReturnValueOnce(answer.promise)

  const run = runClipTool(CLIP, TOOL)

  useClipRunStore.getState().setRun(KEY, { isCancelled: true })
  answer.resolve(recordOf('run'))
  await run

  expect(cancelTool).toHaveBeenCalledWith('run')
  expect(useClipRunStore.getState().runs).toEqual({})
})

it('says so when the cancel is not confirmed, and frees the clip', async () => {
  vi.mocked(cancelTool).mockResolvedValue('unconfirmed')

  const run = runClipTool(CLIP, TOOL)

  await vi.waitFor(() => {
    expect(useClipRunStore.getState().runs[KEY]?.runId).toBe('run')
  })

  await cancelToolRun('run')
  await run

  expect(useClipRunStore.getState().runs).toEqual({})
  expect(runEntries.get('run')?.record?.status).toBe('cancel_unconfirmed')
})

it('keeps the clip when the cancel fails, because the tool still runs', async () => {
  vi.mocked(cancelTool).mockRejectedValue(new Error('offline'))
  void runClipTool(CLIP, TOOL)

  await vi.waitFor(() => {
    expect(useClipRunStore.getState().runs[KEY]?.runId).toBe('run')
  })

  await cancelToolRun('run')
  expect(useClipRunStore.getState().runs[KEY]?.runId).toBe('run')
})
