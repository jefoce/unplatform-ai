import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useEditorStore } from '@/features/editor/editor-store'
import {
  type RelinkRequest,
  startRelink,
  stopRelink,
  takeRelink,
  useMissing,
} from '@/features/editor/missing-store'
import { relinkTo } from '@/features/editor/relink'

import { deferred } from './helpers/deferred'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const mocks = vi.hoisted(() => {
  return { source: vi.fn() }
})

vi.mock('@/lib/api/editor', () => {
  return { fetchEditorSource: mocks.source }
})

vi.mock('@/lib/api/uploads', () => {
  return { linkGenerationFile: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }
})

const INFO = {
  hasAudio: true,
  durationSec: 60,
  width: 1280,
  height: 720,
  peaks: [],
  output: null,
}

function upload(id: string): Parameters<typeof relinkTo>[0] {
  return { id, kind: 'video', originalName: id } as Parameters<typeof relinkTo>[0]
}

function pick(): RelinkRequest {
  const request = takeRelink()

  if (!request) {
    throw new Error('Nothing is being replaced')
  }

  return request
}

function refs(): string[] {
  return (useEditorStore.getState().project?.clips ?? []).map((entry) => {
    return entry.sourceRef
  })
}

beforeEach(() => {
  mocks.source.mockReset().mockResolvedValue(INFO)
  useEditorStore.getState().load(project([clip({})]))
  startRelink('uploads/a')
  useMissing.setState({ refs: ['uploads/a'] })
})

describe('an answer that comes late', () => {
  it('leaves the next project alone, although it misses the same file', async () => {
    const answer = deferred<typeof INFO>()

    mocks.source.mockReturnValueOnce(answer.promise)

    const run = relinkTo(upload('new'), pick())

    useEditorStore.getState().load({ ...project([clip({})]), id: 'next' })
    useMissing.setState({ refs: ['uploads/a'] })
    answer.resolve(INFO)
    await run

    expect(refs()).toEqual(['uploads/a'])
    expect(useMissing.getState().refs).toEqual(['uploads/a'])
  })

  it('changes nothing after a cancel', async () => {
    const request = pick()

    stopRelink()
    await relinkTo(upload('new'), request)
    expect(refs()).toEqual(['uploads/a'])
  })

  it('does not win against a newer pick', async () => {
    const answer = deferred<typeof INFO>()

    mocks.source.mockReturnValueOnce(answer.promise)

    const first = relinkTo(upload('first'), pick())
    const second = relinkTo(upload('second'), pick())

    await second
    answer.resolve(INFO)
    await first

    expect(refs()).toEqual(['uploads/second'])
    expect(useMissing.getState()).toMatchObject({ refs: [], relinking: null })
  })
})
