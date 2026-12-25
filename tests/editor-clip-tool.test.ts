import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolKind } from '@/core/tools/tool-kind'
import { useEditorStore } from '@/features/editor/editor-store'
import {
  clipRunKey,
  useClipRunStore,
  useClipToolModeStore,
} from '@/features/editor/tools/clip-tool-store'
import { runClipTool, type ToolClip } from '@/features/editor/tools/run-clip-tool'

import { deferred } from './helpers/deferred'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const mocks = vi.hoisted(() => {
  return { start: vi.fn(), track: vi.fn(), cancel: vi.fn(), info: vi.fn(), error: vi.fn() }
})

vi.mock('@/features/generator/generate/tool-bar-run', () => {
  return { startToolBarRun: mocks.start }
})

vi.mock('@/features/tools/tool-run-track', () => {
  return {
    trackToolRun: (id: string) => {
      return {
        onComplete: () => {
          return mocks.track(id)
        },
      }
    },
  }
})

vi.mock('@/features/tools/tool-run-status', () => {
  return { cancelToolRun: mocks.cancel }
})

vi.mock('@/lib/api/uploads', () => {
  return {
    linkGenerationFile: async ({ generationId }: { generationId: string }) => {
      return { id: generationId }
    },
  }
})

vi.mock('@/lib/api/editor', () => {
  return {
    fetchEditorSource: async () => {
      return {
        hasAudio: true,
        durationSec: 60,
        width: 1920,
        height: 1080,
        peaks: [],
        output: null,
      }
    },
  }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.error }
})

vi.mock('sonner', () => {
  return { toast: { info: mocks.info, success: vi.fn() } }
})

const KEY = clipRunKey(project([]).id, 'first')
const TOOL: ToolKind = 'remove_background'
const FIRST = clip({ id: 'first' }) as ToolClip
const SECOND = clip({ id: 'second', startFrame: 100 }) as ToolClip

function refs(): string[] {
  return (useEditorStore.getState().project?.clips ?? []).map((entry) => {
    return entry.sourceRef
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.start.mockResolvedValue({ record: { id: 'run' } })
  mocks.track.mockResolvedValue({ status: 'completed' })
  useClipRunStore.setState({ runs: {} })
  useClipToolModeStore.getState().enter(TOOL)
  useEditorStore.getState().load(project([FIRST, SECOND]))
})

describe('a tool on a clip', () => {
  it('takes the clip at the click, so a second start does nothing', async () => {
    const answer = deferred<unknown>()

    mocks.start.mockReturnValueOnce(answer.promise)

    const run = runClipTool(FIRST, TOOL)

    expect(useClipRunStore.getState().runs[KEY]).toEqual({ runId: null, isCancelled: false })
    await runClipTool(FIRST, TOOL)
    expect(mocks.start).toHaveBeenCalledTimes(1)

    answer.resolve({ record: { id: 'run' } })
    await run
    expect(refs()).toEqual(['uploads/run', 'uploads/a'])
    expect(useClipRunStore.getState().runs).toEqual({})
  })

  it('works on two clips at the same time', async () => {
    const slow = deferred<unknown>()

    mocks.start
      .mockResolvedValueOnce({ record: { id: 'slow' } })
      .mockResolvedValueOnce({ record: { id: 'fast' } })

    mocks.track.mockImplementation((id: string) => {
      if (id === 'slow') {
        return slow.promise
      }

      return Promise.resolve({ status: 'completed' })
    })

    const first = runClipTool(FIRST, TOOL)

    await runClipTool(SECOND, TOOL)
    expect(Object.keys(useClipRunStore.getState().runs)).toEqual([KEY])

    slow.resolve({ status: 'completed' })
    await first
    expect(refs()).toEqual(['uploads/slow', 'uploads/fast'])
  })

  it('cancels a run that gets its number after the cancel', async () => {
    const answer = deferred<unknown>()

    mocks.start.mockReturnValueOnce(answer.promise)
    mocks.track.mockResolvedValue({ status: 'cancelled' })

    const run = runClipTool(FIRST, TOOL)

    useClipRunStore.getState().setRun(KEY, { isCancelled: true })
    answer.resolve({ record: { id: 'run' } })
    await run

    expect(mocks.cancel).toHaveBeenCalledWith('run')
    expect(refs()).toEqual(['uploads/a', 'uploads/a'])
  })

  it('frees the clip when the start fails', async () => {
    mocks.start.mockRejectedValueOnce(new Error('offline'))
    await runClipTool(FIRST, TOOL)

    expect(mocks.error).toHaveBeenCalled()
    expect(useClipRunStore.getState().runs).toEqual({})
  })
})

describe('a tool that ends after the project was left', () => {
  const next = { ...project([clip({ id: 'elsewhere' })]), id: 'next' }

  it('still gives the clip its result when the project is open again', async () => {
    const done = deferred<unknown>()

    mocks.track.mockReturnValueOnce(done.promise)

    const opened = useEditorStore.getState().project
    const run = runClipTool(FIRST, TOOL)

    useEditorStore.getState().load(next)
    useEditorStore.getState().load(opened)
    done.resolve({ status: 'completed' })
    await run

    expect(refs()).toEqual(['uploads/run', 'uploads/a'])
  })

  it('leaves another project alone and says where the result is', async () => {
    const done = deferred<unknown>()

    mocks.track.mockReturnValueOnce(done.promise)

    const run = runClipTool(FIRST, TOOL)

    useEditorStore.getState().load(next)
    done.resolve({ status: 'completed' })
    await run

    expect(refs()).toEqual(['uploads/a'])
    expect(mocks.info).toHaveBeenCalled()
  })

  it('leaves another project alone, even with the same clip and file', async () => {
    const done = deferred<unknown>()

    mocks.track.mockReturnValueOnce(done.promise)

    const run = runClipTool(FIRST, TOOL)

    useEditorStore.getState().load({ ...project([FIRST]), id: 'copy' })
    done.resolve({ status: 'completed' })
    await run

    expect(refs()).toEqual(['uploads/a'])
  })

  it('does not touch a clip that shows another file by now', async () => {
    const done = deferred<unknown>()

    mocks.track.mockReturnValueOnce(done.promise)

    const run = runClipTool(FIRST, TOOL)

    useEditorStore.getState().load(project([{ ...FIRST, sourceRef: 'uploads/newer' }]))
    done.resolve({ status: 'completed' })
    await run

    expect(refs()).toEqual(['uploads/newer'])
  })
})
