import { isEmpty, isNil } from 'lodash-es'

import type { SoundMixPart } from '@/core/sound-mix/api'
import type { SoundMix } from '@/core/sound-mix/mix'
import {
  channelSamples,
  CHUNK_SEC,
  chunkAt,
  PART_CHANNELS,
  PART_RATE,
} from '@/core/sound-mix/preview-chunks'
import { fetchPartChunk } from '@/lib/api/sound-mix'
import { pause } from '@/lib/pause'

/** Sound that is ready ahead of the playhead. */
const AHEAD_SEC = 3
const CHUNKS_KEPT = 6

/** Smooths a slider move, so it does not click. */
const GAIN_SEC = 0.02

/** One more try fits into the sound that is ready ahead. */
const RETRY_MS = 200

type ChunkBuffers = (AudioBuffer | null)[]

/** Media second `mediaSec` is heard at context second `contextSec`. */
interface Anchor {
  mediaSec: number
  contextSec: number
}

interface PartsPlayerParams {
  context: AudioContext
  parts: SoundMixPart[]

  /** A piece did not load twice. Going on would leave a silent hole. */
  onFailed: () => void
}

/**
 * Plays the parts of a split sound together, exact to the sample, each at its own volume.
 * It loads a few seconds at a time, so the length of the file does not matter.
 */
export class PartsPlayer {
  private readonly context: AudioContext
  private readonly parts: SoundMixPart[]
  private readonly master: GainNode
  private readonly gains: GainNode[]
  private readonly chunks = new Map<number, Promise<ChunkBuffers | null>>()
  private sources: AudioBufferSourceNode[] = []
  private anchor: Anchor | null = null
  private next = 0
  private readonly onFailed: () => void

  constructor(params: PartsPlayerParams) {
    const { context, parts, onFailed } = params

    this.context = context
    this.parts = parts
    this.onFailed = onFailed
    this.master = context.createGain()
    this.master.connect(context.destination)

    this.gains = parts.map(() => {
      const gain = context.createGain()

      gain.connect(this.master)

      return gain
    })
  }

  setMix(mix: SoundMix): void {
    for (const [index, gain] of this.gains.entries()) {
      gain.gain.setTargetAtTime(mix[index] ?? 1, this.context.currentTime, GAIN_SEC)
    }
  }

  setMuted(isMuted: boolean): void {
    const level = isMuted ? 0 : 1

    this.master.gain.setTargetAtTime(level, this.context.currentTime, GAIN_SEC)
  }

  /** Second of the media that is heard now. Null while nothing plays. */
  position(): number | null {
    if (isNil(this.anchor)) {
      return null
    }

    return this.anchor.mediaSec + this.context.currentTime - this.anchor.contextSec
  }

  /** Plays from this second of the media, which plays there right now. */
  start(mediaSec: number): void {
    this.stop()

    const now = Math.round(this.context.currentTime * PART_RATE) / PART_RATE

    this.anchor = { mediaSec: Math.round(mediaSec * PART_RATE) / PART_RATE, contextSec: now }
    this.next = chunkAt(mediaSec)
    void this.fill()
  }

  stop(): void {
    for (const source of this.sources) {
      source.stop()
      source.disconnect()
    }

    this.sources = []
    this.anchor = null
  }

  /** Schedules every chunk that is due soon. Call it a few times per second. */
  async fill(): Promise<void> {
    const { anchor } = this

    while (!isNil(anchor) && this.anchor === anchor) {
      const chunk = this.next

      if (chunk * CHUNK_SEC > (this.position() ?? 0) + AHEAD_SEC) {
        return
      }

      this.next += 1

      const buffers = await this.load(chunk)

      // Stopped or moved while the chunk was on its way.
      if (this.anchor !== anchor) {
        return
      }

      if (isNil(buffers)) {
        this.stop()
        this.onFailed()

        return
      }

      this.schedule(buffers, anchor.contextSec + chunk * CHUNK_SEC - anchor.mediaSec)
    }
  }

  private schedule(buffers: ChunkBuffers, when: number): void {
    const late = Math.max(0, this.context.currentTime - when)

    for (const [index, buffer] of buffers.entries()) {
      const gain = this.gains[index]

      if (isNil(buffer) || isNil(gain) || late >= buffer.duration) {
        continue
      }

      const source = this.context.createBufferSource()

      source.buffer = buffer
      source.connect(gain)
      source.start(when + late, late)

      source.addEventListener('ended', () => {
        source.disconnect()

        this.sources = this.sources.filter((other) => {
          return other !== source
        })
      })

      this.sources.push(source)
    }
  }

  /** Null when it failed twice. */
  private load(chunk: number): Promise<ChunkBuffers | null> {
    const known = this.chunks.get(chunk)

    if (!isNil(known)) {
      return known
    }

    const loading = this.fetchChunk(chunk)
      .catch(async () => {
        await pause(RETRY_MS)

        return this.fetchChunk(chunk)
      })
      .catch(() => {
        this.chunks.delete(chunk)

        return null
      })

    this.chunks.set(chunk, loading)

    for (const old of [...this.chunks.keys()].slice(0, -CHUNKS_KEPT)) {
      this.chunks.delete(old)
    }

    return loading
  }

  private fetchChunk(chunk: number): Promise<ChunkBuffers> {
    return Promise.all(
      this.parts.map(async (part) => {
        return this.decode(await fetchPartChunk(part, chunk))
      }),
    )
  }

  /** Null after the end of the file. */
  private decode(data: ArrayBuffer): AudioBuffer | null {
    const left = channelSamples(data, 0)

    if (isEmpty(left)) {
      return null
    }

    const buffer = this.context.createBuffer(PART_CHANNELS, left.length, PART_RATE)

    buffer.copyToChannel(left, 0)
    buffer.copyToChannel(channelSamples(data, 1), 1)

    return buffer
  }
}
