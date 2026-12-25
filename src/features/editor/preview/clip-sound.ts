import { isNil, range } from 'lodash-es'

import type { EditorClip } from '@/core/editor/types'

import { CHUNK_SEC, type SoundChunks } from './sound-chunks'

/** Sound is scheduled this far ahead of the playhead. */
const AHEAD_SEC = 6

/** Maps timeline seconds to seconds of the audio context. */
export interface SoundClock {
  context: AudioContext

  /** Context time at which the timeline stands at `originSec`. */
  startAt: number
  originSec: number
}

interface ClipSoundParams {
  clip: EditorClip
  fps: number
  clock: SoundClock
  chunks: SoundChunks
  output: AudioNode
}

/** `fileIn` is the clip start inside the stretched file. */
interface ClipPlace {
  fileIn: number
  startSec: number
  lengthSec: number
}

/** Everything that moves samples in time. Volume changes do not need a new schedule. */
export function soundTiming(clip: EditorClip): string {
  const { sourceRef, startFrame, durationFrames, sourceInSec, speed, trackId } = clip

  return JSON.stringify([sourceRef, startFrame, durationFrames, sourceInSec, speed, trackId])
}

/** One clip in the mix. Its chunks start at exact sample times, so clips never drift apart. */
export class ClipSound {
  readonly gain: GainNode
  readonly timing: string
  private readonly params: ClipSoundParams
  private readonly scheduled = new Set<number>()
  private readonly nodes = new Set<AudioBufferSourceNode>()
  private isStopped = false

  constructor(params: ClipSoundParams) {
    this.params = params
    this.timing = soundTiming(params.clip)
    this.gain = params.clock.context.createGain()
    this.gain.gain.value = 0
    this.gain.connect(params.output)
  }

  /** Schedules the chunks between the playhead and a few seconds later. */
  async schedule(timelineSec: number): Promise<void> {
    const { clip, fps } = this.params
    const startSec = clip.startFrame / fps
    const lengthSec = clip.durationFrames / fps
    const from = Math.max(0, timelineSec - startSec)
    const to = Math.min(lengthSec, timelineSec + AHEAD_SEC - startSec)

    if (to <= from) {
      return
    }

    // Files are already stretched to the clip speed, so file time is clip time from here on.
    const fileIn = clip.sourceInSec / clip.speed
    const first = Math.floor((fileIn + from) / CHUNK_SEC)
    const last = Math.floor((fileIn + to - 0.0001) / CHUNK_SEC)

    const wanted = range(first, last + 1).filter((index) => {
      return !this.scheduled.has(index)
    })

    await Promise.all(
      wanted.map((index) => {
        this.scheduled.add(index)

        return this.scheduleChunk(index, { fileIn, startSec, lengthSec })
      }),
    )
  }

  stop(): void {
    this.isStopped = true

    for (const node of this.nodes) {
      node.stop()
    }

    this.gain.disconnect()
  }

  private async scheduleChunk(index: number, place: ClipPlace): Promise<void> {
    const { clip, clock, chunks } = this.params
    const { context } = clock
    const { sourceRef, speed } = clip
    const buffer = await chunks.load(context, { sourceRef, speed, index })

    if (isNil(buffer) || this.isStopped) {
      return
    }

    // Clip seconds at which this chunk begins and ends, cut to the clip.
    const chunkStart = index * CHUNK_SEC - place.fileIn
    const from = Math.max(0, chunkStart)
    const to = Math.min(place.lengthSec, chunkStart + buffer.duration)
    const when = clock.startAt + place.startSec + from - clock.originSec
    // A chunk that arrives late joins in the middle instead of playing late.
    const late = Math.max(0, context.currentTime - when)

    if (to - from - late <= 0) {
      return
    }

    const node = context.createBufferSource()

    node.buffer = buffer
    node.connect(this.gain)
    this.nodes.add(node)

    node.addEventListener('ended', () => {
      this.nodes.delete(node)
    })

    node.start(when + late, from - chunkStart + late, to - from - late)
  }
}
