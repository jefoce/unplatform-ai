// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { PlaybackEngine } from '@/features/editor/preview/playback-engine'
import type { SoundBoard } from '@/features/editor/preview/sound-board'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

/** Time from play to the first sound, as with a wireless headphone. */
const DELAY_SEC = 0.4

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })

  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    return setTimeout(() => {
      run(performance.now())
    }, 16)
  })

  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    clearTimeout(id)
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('waits on the playhead until the sound starts, and never shows frames before it', async () => {
  const drawn: number[] = []

  const board = {
    open: vi.fn().mockResolvedValue(undefined),
    start: vi.fn().mockResolvedValue(DELAY_SEC),
    stop: vi.fn(),
    update: vi.fn(),
    heardSec: () => {
      return null
    },
  }

  const engine = new PlaybackEngine({
    getProject: () => {
      return project([clip({ kind: 'image' })])
    },
    videosNear: () => {
      return []
    },
    players: new Map(),
    board: board as unknown as SoundBoard,
    onDraw: (timeSec) => {
      drawn.push(timeSec)
    },
    onTime: vi.fn(),
    onPlaying: vi.fn(),
  })

  engine.scrub(1)
  drawn.length = 0
  void engine.play()
  await vi.advanceTimersByTimeAsync(200)
  engine.pause()

  expect(Math.min(...drawn)).toBe(1)
  expect(engine.timeAt(performance.now())).toBe(1)

  void engine.play()
  await vi.advanceTimersByTimeAsync(900)
  expect(engine.timeAt(performance.now())).toBeGreaterThan(1.4)
  expect(Math.min(...drawn)).toBe(1)
  engine.pause()
})
