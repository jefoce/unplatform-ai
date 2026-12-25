import { isNil } from 'lodash-es'

import { editorSoundUrl } from '@/lib/api/editor'

/** The server writes 16-bit stereo at 48 kHz after a plain 44-byte header. */
export const SOUND_RATE = 48_000
const CHANNELS = 2
const FRAME_BYTES = CHANNELS * 2
const HEADER_BYTES = 44

export const CHUNK_SEC = 4
const CHUNK_FRAMES = CHUNK_SEC * SOUND_RATE

/** One chunk is about 1.5 MB in memory. */
const CHUNKS_KEPT = 32

export interface ChunkRequest {
  sourceRef: string
  speed: number

  /** Position in the file, in chunks. */
  index: number
}

interface ChunkPlace {
  url: string
  index: number
}

function toBuffer(context: BaseAudioContext, bytes: ArrayBuffer): AudioBuffer | null {
  const samples = new Int16Array(bytes, 0, Math.floor(bytes.byteLength / 2))
  const frames = Math.floor(samples.length / CHANNELS)

  if (frames === 0) {
    return null
  }

  const buffer = context.createBuffer(CHANNELS, frames, SOUND_RATE)

  for (let channel = 0; channel < CHANNELS; channel += 1) {
    const data = buffer.getChannelData(channel)

    for (let frame = 0; frame < frames; frame += 1) {
      data[frame] = (samples[frame * CHANNELS + channel] ?? 0) / 32768
    }
  }

  return buffer
}

/** Loads parts of sound files, so a long song never sits in memory as a whole. */
export class SoundChunks {
  private readonly chunks = new Map<string, Promise<AudioBuffer | null>>()

  load(context: BaseAudioContext, request: ChunkRequest): Promise<AudioBuffer | null> {
    const url = editorSoundUrl(request.sourceRef, request.speed)
    const key = `${url}#${request.index}`
    const known = this.chunks.get(key)

    if (!isNil(known)) {
      // Move it to the end, so the oldest one is dropped first.
      this.chunks.delete(key)
      this.chunks.set(key, known)

      return known
    }

    const loading = this.fetchChunk(context, { url, index: request.index })

    this.chunks.set(key, loading)

    loading.catch(() => {
      this.chunks.delete(key)
    })

    for (const old of [...this.chunks.keys()].slice(0, -CHUNKS_KEPT)) {
      this.chunks.delete(old)
    }

    return loading
  }

  private async fetchChunk(
    context: BaseAudioContext,
    chunk: ChunkPlace,
  ): Promise<AudioBuffer | null> {
    const from = HEADER_BYTES + chunk.index * CHUNK_FRAMES * FRAME_BYTES
    const to = from + CHUNK_FRAMES * FRAME_BYTES - 1
    const response = await fetch(chunk.url, { headers: { range: `bytes=${from}-${to}` } })

    // Past the end of the file.
    if (response.status === 416) {
      return null
    }

    if (!response.ok) {
      throw new Error('Could not load the sound')
    }

    return toBuffer(context, await response.arrayBuffer())
  }
}
