// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  channelSamples,
  CHUNK_SEC,
  chunkAt,
  chunkRange,
  PART_RATE,
} from '@/core/sound-mix/preview-chunks'
import { followMedia } from '@/features/tools/sound/follow-media'
import { PartsPlayer } from '@/features/tools/sound/parts-player'
import { findStagePlayer, registerStagePlayer } from '@/lib/stage-players'

const api = vi.hoisted(() => {
  return { fetchPartChunk: vi.fn() }
})

vi.mock('@/lib/api/sound-mix', () => {
  return api
})

interface Started {
  when: number
  offset: number
}

class FakeContext {
  currentTime = 10
  destination = {}
  started: Started[] = []
  levels: number[] = []

  createGain() {
    const { levels } = this

    return {
      connect: vi.fn(),
      gain: {
        setTargetAtTime: (value: number) => {
          levels.push(value)
        },
      },
    }
  }

  createBuffer(_: number, length: number, rate: number) {
    return { duration: length / rate, copyToChannel: vi.fn() }
  }

  createBufferSource() {
    return {
      connect: vi.fn(),
      disconnect: vi.fn(),
      stop: vi.fn(),
      addEventListener: vi.fn(),
      start: (when: number, offset: number) => {
        this.started.push({ when, offset })
      },
    }
  }
}

const PARTS = ['a', 'b', 'c'].map((name) => {
  return { sourceRef: `uploads/${name}`, startSec: 0 }
})

function newPlayer() {
  const context = new FakeContext()
  const onFailed = vi.fn()

  const player = new PartsPlayer({
    context: context as unknown as AudioContext,
    parts: PARTS,
    onFailed,
  })

  return { context, player, onFailed }
}

function settle(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 5)
  })
}

beforeEach(() => {
  api.fetchPartChunk.mockReset()
  api.fetchPartChunk.mockResolvedValue(new ArrayBuffer(CHUNK_SEC * PART_RATE * 4))
})

describe('chunks of a part file', () => {
  it('follow each other without a gap or an overlap', () => {
    expect(chunkRange(0, 0)).toBe('bytes=44-352843')
    expect(chunkRange(1, 0)).toBe('bytes=352844-705643')
    expect(chunkRange(0, 1)).toBe(`bytes=${44 + PART_RATE * 4}-${44 + PART_RATE * 12 - 1}`)
    expect(chunkAt(3.9)).toBe(1)
  })

  it('come apart into left and right', () => {
    const data = new Int16Array([16_384, -16_384, 0, 32_767]).buffer

    expect([...channelSamples(data, 0)]).toEqual([0.5, 0])
    expect(channelSamples(data, 1)[0]).toBe(-0.5)
  })
})

describe('playing the parts', () => {
  it('starts all of them at the same moment, in the middle of a chunk', async () => {
    const { context, player } = newPlayer()

    player.start(2.5)
    await settle()

    expect(context.started.slice(0, 3)).toEqual([
      { when: 10, offset: 0.5 },
      { when: 10, offset: 0.5 },
      { when: 10, offset: 0.5 },
    ])

    // The next chunk joins exactly where this one ends.
    expect(context.started[3]).toEqual({ when: 11.5, offset: 0 })
    expect(player.position()).toBe(2.5)
  })

  it('stays quiet when it was stopped while the sound was loading', async () => {
    const { context, player } = newPlayer()

    player.start(0)
    player.stop()
    await settle()

    expect(context.started).toEqual([])
    expect(player.position()).toBeNull()
  })

  it('loads a piece again that failed, without a gap', async () => {
    const { context, player, onFailed } = newPlayer()

    api.fetchPartChunk.mockRejectedValueOnce(new Error('offline'))
    player.start(0)

    await vi.waitFor(() => {
      expect(context.started).toContainEqual({ when: 10, offset: 0 })
      expect(context.started).toContainEqual({ when: 12, offset: 0 })
    })

    expect(onFailed).not.toHaveBeenCalled()
  })

  it('gives up out loud instead of playing a silent hole', async () => {
    const { player, onFailed } = newPlayer()

    api.fetchPartChunk.mockRejectedValue(new Error('offline'))
    player.start(0)

    await vi.waitFor(() => {
      expect(onFailed).toHaveBeenCalledTimes(1)
    })

    expect(player.position()).toBeNull()
  })

  it('takes the end of the file for what it is', async () => {
    const { context, player, onFailed } = newPlayer()

    api.fetchPartChunk.mockResolvedValue(new ArrayBuffer(0))
    player.start(0)
    await settle()

    expect(context.started).toEqual([])
    expect(onFailed).not.toHaveBeenCalled()
  })
})

describe('following a player', () => {
  const media = document.createElement('video')
  const state = { paused: false, currentTime: 4 }

  Object.defineProperties(media, {
    paused: {
      get: () => {
        return state.paused
      },
    },
    readyState: { value: 4 },
    currentTime: {
      get: () => {
        return state.currentTime
      },
    },
  })

  let release: (() => void) | null = null

  afterEach(() => {
    release?.()
    release = null
    state.paused = false
    state.currentTime = 4
  })

  it('starts, pauses and jumps with it', () => {
    const { player } = newPlayer()

    release = followMedia(media, player)
    expect(player.position()).toBe(4)

    state.paused = true
    media.dispatchEvent(new Event('pause'))
    expect(player.position()).toBeNull()

    state.paused = false
    state.currentTime = 9
    media.dispatchEvent(new Event('seeked'))
    expect(player.position()).toBe(9)
  })

  it('catches up when the two drift apart', async () => {
    const { player } = newPlayer()

    release = followMedia(media, player)
    state.currentTime = 4.3

    await vi.waitFor(() => {
      expect(player.position()).toBeCloseTo(4.3)
    })
  })

  it('silences the player without its mute button, and gives the sound back', () => {
    const { context, player } = newPlayer()

    media.volume = 0.7
    release = followMedia(media, player)
    expect(media.volume).toBe(0)
    expect(media.muted).toBe(false)

    media.muted = true
    media.dispatchEvent(new Event('volumechange'))
    expect(context.levels.at(-1)).toBe(0)

    media.muted = false
    release()
    release = null
    expect(media.volume).toBeCloseTo(0.7)
    expect(player.position()).toBeNull()
  })
})

describe('players on the stage', () => {
  it('are found by the first id that is on screen', () => {
    const player = { element: vi.fn(), start: vi.fn() }
    const remove = registerStagePlayer('modal-1', player)

    expect(findStagePlayer(['version-1', 'modal-1'])).toBe(player)
    remove()
    expect(findStagePlayer(['version-1', 'modal-1'])).toBeNull()
  })
})
