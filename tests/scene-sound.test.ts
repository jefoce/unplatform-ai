import { isNil, noop, times } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SceneDocument } from '../src/core/scene/scene-document'
import type { Speech } from '../src/core/scene/speech'
import { readLimited } from '../src/features/scene/open-sound'
import { saveRender } from '../src/features/scene/scene-output'
import { clipSound } from '../src/features/scene/scene-sound'
import type { SceneStage } from '../src/features/scene/scene-stage'
import { documentOf, settingsOf } from './helpers/scene'

const api = vi.hoisted(() => {
  return { createSceneClip: vi.fn(), createSceneStill: vi.fn(), saveScene: vi.fn() }
})

vi.mock('../src/lib/api/scene', () => {
  return api
})

vi.mock('../src/lib/api/scenes', () => {
  return {
    lookupScene: vi.fn().mockResolvedValue({ upload: null, hash: 'x' }),
    saveScene: api.saveScene,
  }
})

vi.mock('../src/features/scene/use-scenes', () => {
  return { refreshScenes: vi.fn() }
})

const RATE = 48_000

/** No length when the browser cannot tell it. */
interface FakeFile {
  seconds: number | null
  level: number
}

/** Every file the fake browser knows, by upload id. */
const files = new Map<string, FakeFile>()
const opened: string[] = []

/** Runs while a file is being decoded. */
let decoding: (id: string) => Promise<void>
let openNow = 0
let mostOpen = 0

function fileAt(url: string): FakeFile | undefined {
  return [...files].find(([id]) => {
    return url.includes(id)
  })?.[1]
}

class FakeAudio {
  onloadedmetadata: (() => void) | null = null
  ondurationchange: (() => void) | null = null
  onerror: (() => void) | null = null
  duration = NaN
  currentTime = 0
  preload = ''

  set src(url: string) {
    const file = fileAt(url)

    queueMicrotask(() => {
      if (isNil(file?.seconds)) {
        this.onerror?.()
      } else {
        this.duration = file.seconds
        this.onloadedmetadata?.()
      }
    })
  }

  removeAttribute(): void {
    this.preload = 'none'
  }
}

class FakeContext {
  async decodeAudioData(bytes: ArrayBuffer): Promise<unknown> {
    const id = new TextDecoder().decode(bytes)
    const { seconds, level } = files.get(id) ?? { seconds: 1, level: 0 }

    opened.push(id)
    openNow += 1
    mostOpen = Math.max(mostOpen, openNow)
    await decoding(id)
    openNow -= 1

    const samples = new Float32Array((seconds ?? 1) * RATE).fill(level)

    return {
      numberOfChannels: 1,
      getChannelData: () => {
        return samples
      },
    }
  }
}

function idOf(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
}

type SpeakerChange = Partial<Speech> & Pick<Speech, 'audioId'>

function sceneOf(speakers: readonly SpeakerChange[]): SceneDocument {
  const document = documentOf('studio')

  const person = document.objects.find((object) => {
    return object.body
  })

  if (!person?.body) {
    throw new Error('No person')
  }

  const { body } = person

  return {
    ...document,
    objects: speakers.map((speaker, index) => {
      const speech: Speech = {
        ...{ title: 'v', mime: 'audio/wav', frames: '', strength: 1 },
        ...{ start: 0, from: 0, length: 5, seconds: 5 },
        ...speaker,
      }

      return { ...person, id: `p${String(index)}`, body: { ...body, speech } }
    }),
  }
}

/** Loudness of the left side at a second of the clip, from the finished file. */
async function levelAt(sound: Blob | null, seconds: number): Promise<number> {
  const view = new DataView((await sound?.arrayBuffer()) ?? new ArrayBuffer(0))

  return view.getInt16(44 + Math.round(seconds * RATE) * 4, true) / 0x7fff
}

beforeEach(() => {
  files.clear()
  opened.length = 0
  mostOpen = 0

  decoding = () => {
    return Promise.resolve()
  }

  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('OfflineAudioContext', FakeContext)

  vi.stubGlobal('fetch', (url: string) => {
    const id = [...files.keys()].find((key) => {
      return url.includes(key)
    })

    return Promise.resolve(new Response(id ?? '', { status: isNil(id) ? 404 : 200 }))
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the sound of a clip', () => {
  it('opens one file for two hundred speakers, and one file at a time', async () => {
    files.set(idOf(1), { seconds: 10, level: 0.001 })
    files.set(idOf(2), { seconds: 10, level: 0.002 })

    const speakers = times(200, (index) => {
      return { audioId: idOf((index % 2) + 1), from: (index % 5) + 0.1 }
    })

    const sound = await clipSound(sceneOf(speakers))

    expect(opened).toEqual([idOf(1), idOf(2)])
    expect(mostOpen).toBe(1)
    expect(await levelAt(sound, 2)).toBeCloseTo(100 * 0.001 + 100 * 0.002, 2)
  })

  it('puts every part at its own moment', async () => {
    files.set(idOf(1), { seconds: 10, level: 0.5 })

    const sound = await clipSound(sceneOf([{ audioId: idOf(1), start: 2, from: 1, seconds: 1 }]))

    expect(await levelAt(sound, 1.9)).toBe(0)
    expect(await levelAt(sound, 2.5)).toBeCloseTo(0.5, 2)
    expect(await levelAt(sound, 3.1)).toBe(0)
  })

  it('never opens a sound that is too long, or whose length nobody can tell', async () => {
    files.set(idOf(1), { seconds: 601, level: 0 })
    files.set(idOf(2), { seconds: null, level: 0 })

    await expect(clipSound(sceneOf([{ audioId: idOf(1) }]))).rejects.toThrow('longer than 10')
    await expect(clipSound(sceneOf([{ audioId: idOf(2) }]))).rejects.toThrow('cannot be read')
    await expect(clipSound(sceneOf([{ audioId: idOf(3) }]))).rejects.toThrow('missing')
    expect(opened).toEqual([])
  })

  it('stops reading a file that is bigger than it said, or said nothing', async () => {
    const small = new Response(new Uint8Array(10))

    expect((await readLimited(small, 10)).byteLength).toBe(10)

    await expect(readLimited(new Response(new Uint8Array(11)), 10)).rejects.toThrow(
      'bigger than 256 MB',
    )
  })
})

describe('cancelling an export', () => {
  const renderFrames = vi.fn()

  function saveClip(signal: AbortSignal): Promise<unknown> {
    const document = sceneOf([{ audioId: idOf(1) }, { audioId: idOf(2) }])

    return saveRender({
      stage: { renderFrames } as unknown as SceneStage,
      settings: { ...settingsOf(document), shot: { kind: 'clip' } },
      sceneId: null,
      title: 'Scene',
      signal,
      onProgress: vi.fn(),
    })
  }

  beforeEach(() => {
    renderFrames.mockReset().mockResolvedValue([])
    api.createSceneClip.mockReset().mockResolvedValue({ id: 'clip' })
    api.saveScene.mockReset().mockResolvedValue({})
    files.set(idOf(1), { seconds: 5, level: 0.1 })
    files.set(idOf(2), { seconds: 5, level: 0.1 })
  })

  it('opens nothing more, draws and sends nothing, and the next one works', async () => {
    const abort = new AbortController()

    decoding = () => {
      abort.abort()

      return Promise.resolve()
    }

    await expect(saveClip(abort.signal)).rejects.toThrow(/abort/i)
    expect(opened).toEqual([idOf(1)])
    expect(renderFrames).not.toHaveBeenCalled()
    expect(api.createSceneClip).not.toHaveBeenCalled()

    opened.length = 0

    decoding = () => {
      return Promise.resolve()
    }

    await saveClip(new AbortController().signal)
    expect(opened).toEqual([idOf(1), idOf(2)])
    expect(api.createSceneClip).toHaveBeenCalledTimes(1)
  })

  it('decodes nothing when it was cancelled while the file was being put together', async () => {
    const abort = new AbortController()
    const { promise: held, resolve: release } = Promise.withResolvers<ArrayBuffer>()
    const joining = vi.spyOn(Blob.prototype, 'arrayBuffer').mockReturnValueOnce(held)
    const cancelled = saveClip(abort.signal)

    await vi.waitFor(() => {
      expect(joining).toHaveBeenCalledTimes(1)
    })

    abort.abort()
    release(new TextEncoder().encode(idOf(1)).buffer)
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    expect(opened).toEqual([])
    expect(renderFrames).not.toHaveBeenCalled()
    joining.mockRestore()

    await saveClip(new AbortController().signal)
    expect(opened).toEqual([idOf(1), idOf(2)])
    expect(api.createSceneClip).toHaveBeenCalledTimes(1)
  })

  it('does not even look at a file when it was cancelled in the queue', async () => {
    const abort = new AbortController()

    let finishFirst: () => void = noop

    decoding = () => {
      return new Promise((resolve) => {
        finishFirst = resolve
      })
    }

    const running = clipSound(sceneOf([{ audioId: idOf(1) }]))
    const waiting = clipSound(sceneOf([{ audioId: idOf(2) }]), abort.signal)

    await vi.waitFor(() => {
      expect(opened).toEqual([idOf(1)])
    })

    abort.abort()
    finishFirst()
    await expect(waiting).rejects.toThrow(/abort/i)
    expect(await running).not.toBeNull()
    expect(opened).toEqual([idOf(1)])
  })
})
