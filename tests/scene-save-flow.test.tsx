// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { clipMoment } from '../src/core/scene/object-motion'
import { SCENE_LOOK_VERSION, type SceneSettings } from '../src/core/scene/scene-settings'
import type { UploadItem } from '../src/core/schemas/upload-item'
import { sendScene } from '../src/features/scene/scene-card-actions'
import { draftsOf } from '../src/features/scene/scene-drafts'
import { endSession, startSession } from '../src/features/scene/scene-session'
import type { SceneStage } from '../src/features/scene/scene-stage'
import { useSceneStore } from '../src/features/scene/scene-store'
import { useSceneRender } from '../src/features/scene/use-scene-render'
import { useSceneBuilderStore } from '../src/features/shared/scene-builder-store'
import { takeHandoffs } from '../src/features/shared/timeline-handoff'
import { currentWorkspaceTab } from '../src/features/shared/use-workspace-tab'
import { brighten, EMPTY_SCENE, openCard, sceneCard } from './helpers/scene-card'

const mocks = vi.hoisted(() => {
  return {
    saveRender: vi.fn(),
    applyUpload: vi.fn(),
    applyImage: vi.fn(),
    setTab: vi.fn(),
    fetchUploads: vi.fn(),
    lookup: vi.fn(),
    confirm: vi.fn(),
    createStage: vi.fn(),
    toast: {
      success: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warning: vi.fn(),
      loading: vi.fn(),
      dismiss: vi.fn(),
    },
  }
})

vi.mock('sonner', () => {
  return { toast: mocks.toast }
})

vi.mock('../src/features/scene/scene-output', () => {
  return { saveRender: mocks.saveRender }
})

vi.mock('../src/features/scene/scene-stage', () => {
  return { CHARACTER_URL: '', SceneStage: { create: mocks.createStage } }
})

vi.mock('../src/features/generator/media-actions', () => {
  return { applyUploadReference: mocks.applyUpload }
})

vi.mock('../src/features/image-generator/media-actions', () => {
  return { applyImageDraftReference: mocks.applyImage }
})

vi.mock('../src/features/generator/store/store', () => {
  const useGeneratorStore = {
    getState: () => {
      return { setTab: mocks.setTab }
    },
  }

  return { useGeneratorStore }
})

vi.mock('../src/lib/api/uploads', () => {
  return { fetchUploads: mocks.fetchUploads }
})

vi.mock('../src/lib/api/scenes', () => {
  return { lookupScene: mocks.lookup }
})

vi.mock('../src/ui/confirm', () => {
  return { confirmAction: mocks.confirm }
})

const A = crypto.randomUUID()
const B = crypto.randomUUID()
const STAGE = {} as SceneStage
const UPLOAD = { id: 'file', kind: 'video' } as UploadItem

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  useSceneBuilderStore.setState({ request: null })
  mocks.applyUpload.mockReturnValue('added')
  mocks.applyImage.mockResolvedValue('added')
  mocks.fetchUploads.mockResolvedValue([UPLOAD])
})

describe('sending a card to a prompt', () => {
  it('never sends an older clip of a scene that changed since', async () => {
    await sendScene(sceneCard(A), 'video')

    expect(mocks.applyUpload).not.toHaveBeenCalled()
    expect(useSceneBuilderStore.getState().request?.purpose).toBe('video')
  })

  it('sends the file that shows the scene as it is', async () => {
    await sendScene(sceneCard(A, { currentUploadId: 'old-clip' }), 'video')

    expect(mocks.fetchUploads).toHaveBeenCalledWith({ ids: ['old-clip'] })
    expect(mocks.applyUpload).toHaveBeenCalledWith(UPLOAD)
    expect(mocks.setTab).toHaveBeenCalledWith('references')
  })
})

describe('sending a card to the timeline', () => {
  beforeEach(() => {
    takeHandoffs()
  })

  it('hands over the finished clip without looking it up first', async () => {
    const card = sceneCard(A, { currentUploadId: 'old-clip' })

    await sendScene(card, 'timeline')

    expect(takeHandoffs()).toEqual([
      {
        uploadId: 'old-clip',
        label: card.title,
        reopen: { purpose: 'timeline', source: { kind: 'record', scene: card } },
      },
    ])

    expect(mocks.fetchUploads).not.toHaveBeenCalled()
    expect(mocks.applyUpload).not.toHaveBeenCalled()
    expect(currentWorkspaceTab()).toBe('timeline')
  })

  it('opens a scene without a current clip first', async () => {
    await sendScene(sceneCard(A), 'timeline')

    expect(takeHandoffs()).toEqual([])
    expect(useSceneBuilderStore.getState().request?.purpose).toBe('timeline')
  })
})

describe('saving', () => {
  const shot = { kind: 'clip' } as const

  it('leaves a newer session alone when the window was closed meanwhile', async () => {
    const { promise, resolve: finish } = Promise.withResolvers<unknown>()

    mocks.saveRender.mockReturnValue(promise)

    await openCard(A)

    const handleSaved = vi.fn()

    const { result, unmount } = renderHook(() => {
      return useSceneRender('video', handleSaved)
    })

    let saving: Promise<void> = Promise.resolve()

    act(() => {
      saving = result.current.save({ stage: STAGE, shot, isCopy: false })
    })

    unmount()
    await openCard(B)
    brighten()
    finish({ scene: sceneCard(A), upload: UPLOAD })
    await saving

    expect(useSceneStore.getState().sceneId).toBe(B)
    expect(draftsOf(B, 'clip')[0]?.document.light).toBe('soft')
    expect(mocks.applyUpload).not.toHaveBeenCalled()
    expect(handleSaved).not.toHaveBeenCalled()
  })

  it('stays open with the saved card when the prompt does not take the file', async () => {
    mocks.saveRender.mockResolvedValue({ scene: sceneCard(B), upload: UPLOAD })
    mocks.applyUpload.mockReturnValue('blocked')
    await openCard(A)

    const handleSaved = vi.fn()

    const { result } = renderHook(() => {
      return useSceneRender('video', handleSaved)
    })

    await act(async () => {
      await result.current.save({ stage: STAGE, shot, isCopy: false })
    })

    expect(handleSaved).not.toHaveBeenCalled()
    expect(mocks.setTab).not.toHaveBeenCalled()
    expect(useSceneStore.getState().sceneId).toBe(B)
  })
})

describe('scene of an old run', () => {
  it('opens at the frame that was used and keeps waiting work for the card', async () => {
    await openCard(A)
    brighten()

    await startSession({
      purpose: 'library',
      source: { kind: 'record', scene: sceneCard(A), at: 0.7 },
    })

    expect(useSceneStore.getState().at).toBe(0.7)
    expect(useSceneStore.getState().document.light).toBe('day')

    endSession()
    expect(draftsOf(A, 'clip')[0]?.document.light).toBe('soft')
  })

  const old: SceneSettings = {
    look: SCENE_LOOK_VERSION - 1,
    document: EMPTY_SCENE,
    output: 'grey',
    shot: { kind: 'still', at: 0 },
  }

  const snapshot = { gone: { kind: 'image', scene: { sceneId: A, hash: '', settings: old } } }

  async function restore() {
    const { restoreSceneRefs } = await import('../src/features/scene/restore-scene-refs')

    return restoreSceneRefs(snapshot as never, ['gone'])
  }

  it('asks before it makes a deleted file again with a newer look, and stops on no', async () => {
    mocks.lookup.mockResolvedValue({ upload: null })
    mocks.confirm.mockResolvedValue(false)

    // The run is submitted only after this resolves, so a rejection means no paid call.
    await expect(restore()).rejects.toThrow('Nothing was sent')
    expect(mocks.createStage).not.toHaveBeenCalled()
  })

  it('stores the new file under the look it was made with', async () => {
    mocks.lookup.mockResolvedValue({ upload: null })
    mocks.confirm.mockResolvedValue(true)
    mocks.createStage.mockResolvedValue({ resize: vi.fn(), dispose: vi.fn() })
    mocks.saveRender.mockResolvedValue({ scene: sceneCard(A), upload: UPLOAD })

    expect((await restore()).get('gone')).toBe(UPLOAD)

    expect(mocks.saveRender).toHaveBeenCalledWith(
      expect.objectContaining({ settings: { ...old, look: SCENE_LOOK_VERSION } }),
    )
  })

  it('uses the old file without a question while it exists', async () => {
    mocks.lookup.mockResolvedValue({ upload: UPLOAD })

    expect((await restore()).get('gone')).toBe(UPLOAD)
    expect(mocks.confirm).not.toHaveBeenCalled()
  })
})

describe('clock', () => {
  it('counts to the last frame, the same for preview and file', () => {
    const last = clipMoment(1, 5)

    expect(last.seconds).toBeCloseTo(119 / 24)
    expect(last.clipSeconds).toBe(last.seconds)
    expect(clipMoment(60 / 119, 5).seconds).toBeCloseTo(60 / 24)
    expect(clipMoment(0, 5).seconds).toBe(0)
  })
})
