/** Format of every part file the split writes: 16 bit stereo behind a plain header. */
export const PART_RATE = 44_100
export const PART_CHANNELS = 2

const HEADER_BYTES = 44
const FRAME_BYTES = PART_CHANNELS * 2

/** Short enough to start fast, long enough to need few requests. */
export const CHUNK_SEC = 2

const CHUNK_FRAMES = CHUNK_SEC * PART_RATE

export function chunkAt(sec: number): number {
  return Math.max(0, Math.floor(sec / CHUNK_SEC))
}

/** Bytes of one chunk of a part, for a range request. `startSec` is where the original starts. */
export function chunkRange(chunk: number, startSec: number): string {
  const frame = Math.round(startSec * PART_RATE) + chunk * CHUNK_FRAMES
  const from = HEADER_BYTES + frame * FRAME_BYTES

  return `bytes=${from}-${from + CHUNK_FRAMES * FRAME_BYTES - 1}`
}

/** Samples of one channel, -1 to 1. */
export function channelSamples(data: ArrayBuffer, channel: number): Float32Array<ArrayBuffer> {
  const view = new DataView(data)
  const samples = new Float32Array(Math.floor(data.byteLength / FRAME_BYTES))

  for (const at of samples.keys()) {
    samples[at] = view.getInt16(at * FRAME_BYTES + channel * 2, true) / 32_768
  }

  return samples
}
