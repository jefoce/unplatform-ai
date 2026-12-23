// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const DRAFT_KEY = 'unplatform-ai:draft'

const mocks = vi.hoisted(() => {
  return { toast: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast: mocks.toast }
})

const waitForRehydrate = () => {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

beforeEach(() => {
  window.localStorage.clear()
  vi.resetModules()
  mocks.toast.mockClear()
})

describe('video draft restore notes', () => {
  it('normalizes audio and quality and shows the notes', async () => {
    window.localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        state: {
          presetId: 'flux-3-1-video',
          tab: 'frames',
          prompts: { frames: 'hello', references: '' },
          audio: false,
          duration: 5,
          aspectRatio: '16:9',
          resolution: '720p',
          quality: 'low',
          frames: { start: null, end: null },
          references: [],
          seed: null,
        },
        version: 3,
      }),
    )

    const { useGeneratorStore } = await import('@/features/generator/store/store')

    await waitForRehydrate()

    const state = useGeneratorStore.getState()

    expect(state.audio).toBe(true)
    expect(state.quality).toBe('low')

    expect(mocks.toast).toHaveBeenCalledWith('Audio is always on for FLUX 3.1 Video')
  })

  it('notes removed frames and seed on draft restore', async () => {
    window.localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        state: {
          presetId: 'flux-3-1-video',
          tab: 'frames',
          prompts: { frames: 'hello', references: '' },
          audio: true,
          duration: 5,
          aspectRatio: '16:9',
          resolution: '720p',
          quality: null,
          frames: { start: 'start', end: 'end' },
          references: [],
          seed: 42,
        },
        version: 3,
      }),
    )

    const { useGeneratorStore } = await import('@/features/generator/store/store')

    await waitForRehydrate()

    const state = useGeneratorStore.getState()

    expect(state.frames.end).toBeNull()
    expect(state.seed).toBeNull()

    expect(mocks.toast).toHaveBeenCalledWith(
      'Seed removed · End frame not supported by FLUX 3.1 Video',
    )
  })

  it('notes removed frames and seed on preset switch', async () => {
    const { useGeneratorStore } = await import('@/features/generator/store/store')

    useGeneratorStore.setState({
      presetId: 'wan-3.0',
      tab: 'frames',
      frames: { start: 'start', end: 'end' },
      seed: 42,
      references: [],
    })

    useGeneratorStore.getState().setPreset('flux-3-1-video')

    const state = useGeneratorStore.getState()

    expect(state.frames.end).toBeNull()
    expect(state.seed).toBeNull()

    expect(mocks.toast).toHaveBeenCalledWith(
      'Seed removed · End frame not supported by FLUX 3.1 Video',
    )
  })
})

describe('video draft legacy audio', () => {
  it('resolves a legacy draft missing audio to the preset default', async () => {
    window.localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        state: {
          presetId: 'minimax-h3-max',
          tab: 'frames',
          prompts: { frames: 'legacy', references: '' },
          duration: 5,
          aspectRatio: '16:9',
          resolution: '768p',
          quality: null,
          frames: { start: null, end: null },
          references: [],
          seed: null,
        },
        version: 3,
      }),
    )

    const { useGeneratorStore } = await import('@/features/generator/store/store')

    await waitForRehydrate()

    const state = useGeneratorStore.getState()

    expect(state.presetId).toBe('minimax-h3-max')
    expect(state.prompts.frames).toBe('legacy')
    expect(state.audio).toBe(false)
    expect(mocks.toast).not.toHaveBeenCalled()
  })
})
