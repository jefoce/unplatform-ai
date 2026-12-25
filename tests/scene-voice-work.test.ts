import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Speech } from '../src/core/scene/speech'
import type { UploadItem } from '../src/core/schemas/upload-item'
import type { SceneRequest } from '../src/features/shared/scene-builder-store'

/** Every request for mouth movement waits here until the test answers it. */
const analyses = vi.hoisted((): ((error?: Error) => void)[] => {
  return []
})

vi.mock('../src/lib/api/scene', () => {
  return {
    createSpeech: () => {
      return new Promise((resolve, reject) => {
        analyses.push((error) => {
          if (error) {
            reject(error)
          } else {
            resolve({ frames: '', seconds: 5 })
          }
        })
      })
    },
  }
})

vi.mock('../src/features/scene/scene-sound', () => {
  return {
    monoVoice: () => {
      return Promise.resolve(new Float32Array(16_000 * 30))
    },
    voicePart: (samples: Float32Array) => {
      return samples
    },
  }
})

vi.mock('sonner', () => {
  return { toast: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), success: vi.fn() } }
})

const { cancelStart, startSession } = await import('../src/features/scene/scene-session')
const { resetSteps, undoScene, useSceneStore } = await import('../src/features/scene/scene-store')
const { addVoice, moveVoice, removeVoice } = await import('../src/features/scene/voice-actions')
const { openVoiceSession, useVoiceWork } = await import('../src/features/scene/voice-work')

function openStudio(): Promise<void> {
  const request: SceneRequest = {
    purpose: 'library',
    source: { kind: 'new', mode: 'clip' },
  } as never

  return startSession(request)
}

function fileOf(name: string): UploadItem {
  return {
    id: `00000000-0000-4000-8000-${name.padStart(12, '0')}`,
    mime: 'audio/wav',
    originalName: name,
  } as UploadItem
}

function add(objectId: string, name: string, session = openVoiceSession()): Promise<void> {
  return addVoice({
    session,
    objectId,
    pick: () => {
      return Promise.resolve({ upload: fileOf(name) })
    },
  })
}

/** The person every new scene has, always with the same id. */
function person(): string {
  return (
    useSceneStore.getState().document.objects.find((object) => {
      return object.body
    })?.id ?? ''
  )
}

function voiceOf(objectId: string): Speech | undefined {
  return useSceneStore.getState().document.objects.find((object) => {
    return object.id === objectId
  })?.body?.speech
}

async function answer(index: number, error?: Error): Promise<void> {
  await vi.waitFor(() => {
    expect(analyses.length).toBeGreaterThan(index)
  })

  analyses[index]?.(error)
}

/** A second person with a voice of their own. */
async function addTwin(): Promise<string> {
  const { document } = useSceneStore.getState()

  const first = document.objects.find((object) => {
    return object.id === person()
  })

  if (!first) {
    throw new Error('No person')
  }

  useSceneStore.setState({
    document: { ...document, objects: [...document.objects, { ...first, id: 'twin' }] },
  })

  return Promise.resolve('twin')
}

async function twoVoices(): Promise<[string, string]> {
  const work = add(person(), '1')

  await answer(0)
  await work

  return [person(), await addTwin()]
}

beforeEach(async () => {
  analyses.length = 0
  await openStudio()
})

describe('a voice that arrives late', () => {
  it('goes to the person who asked for it', async () => {
    const work = add(person(), '1')

    expect(useVoiceWork.getState().pending).toBe(1)
    await answer(0)
    await work
    expect(voiceOf(person())?.title).toBe('1')
    expect(useVoiceWork.getState().pending).toBe(0)
  })

  it('never lands in another scene with the same people', async () => {
    const before = person()
    const work = add(before, '1')

    await openStudio()
    expect(person()).toBe(before)
    await answer(0)
    await work
    expect(voiceOf(person())).toBeUndefined()
    expect(useSceneStore.getState().isPlaying).toBe(false)
    expect(useVoiceWork.getState().pending).toBe(0)
  })

  it('is dropped when the window closed, also after a model download', async () => {
    const session = openVoiceSession()

    cancelStart()
    await openStudio()
    await add(person(), '1', session)
    expect(analyses).toHaveLength(0)
    expect(voiceOf(person())).toBeUndefined()
  })

  it('says nothing about an error in a scene that is gone', async () => {
    const work = add(person(), '1')

    await openStudio()
    await answer(0, new Error('no model'))
    await expect(work).resolves.toBeUndefined()
  })

  it('gives way to a newer one, whatever comes back first', async () => {
    const works = [add(person(), '1'), add(person(), '2')]

    await answer(1)
    await answer(0)
    await Promise.all(works)
    expect(voiceOf(person())?.title).toBe('2')
  })

  it('does not come back after the voice was removed or undone', async () => {
    const first = add(person(), '1')

    await answer(0)
    await first
    useSceneStore.setState({ selectedId: person() })

    const second = add(person(), '2')

    resetSteps()
    removeVoice()
    await answer(1)
    await second
    expect(voiceOf(person())).toBeUndefined()

    // Back to the first voice, and then to none while another one is made.
    undoScene()
    expect(voiceOf(person())?.title).toBe('1')

    const third = add(person(), '3')

    undoScene()
    await answer(2)
    await third
    expect(voiceOf(person())).toBeUndefined()
  })
})

describe('moving voices on the timeline', () => {
  it('keeps the moves of two people apart', async () => {
    const [first, second] = await twoVoices()
    const works = [moveVoice(first, -2), moveVoice(second, -3)]

    await answer(2)
    await answer(1)
    await Promise.all(works)
    expect([voiceOf(first)?.from, voiceOf(second)?.from]).toEqual([2, 3])
  })

  it('keeps the last move of one person, whatever comes back first', async () => {
    const [first] = await twoVoices()
    const works = [moveVoice(first, -2), moveVoice(first, -4)]

    await answer(2)
    await answer(1)
    await Promise.all(works)
    expect(voiceOf(first)?.from).toBe(4)
  })

  it('does not stop a new voice that is on its way', async () => {
    const [first] = await twoVoices()
    const replaced = add(first, '2')
    const moved = moveVoice(first, -2)

    await answer(2)
    await answer(1)
    await Promise.all([replaced, moved])
    expect(voiceOf(first)?.title).toBe('2')
  })
})
