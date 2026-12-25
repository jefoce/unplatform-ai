import 'server-only'

import fs, { type FileHandle } from 'node:fs/promises'

const BYTES_PER_SAMPLE = 2
const HEADER_BYTES = 44
const CHANNELS = 2

function headerOf(rate: number, dataBytes: number): Buffer {
  const header = Buffer.alloc(HEADER_BYTES)

  header.write('RIFF', 0)
  header.writeUInt32LE(36 + dataBytes, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(CHANNELS, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * CHANNELS * BYTES_PER_SAMPLE, 28)
  header.writeUInt16LE(CHANNELS * BYTES_PER_SAMPLE, 32)
  header.writeUInt16LE(BYTES_PER_SAMPLE * 8, 34)
  header.write('data', 36)
  header.writeUInt32LE(dataBytes, 40)

  return header
}

/** Stereo sound that is written stretch by stretch, so its length does not matter. */
export class WavWriter {
  private readonly file: FileHandle
  private readonly rate: number
  private bytes = 0

  private constructor(file: FileHandle, rate: number) {
    this.file = file
    this.rate = rate
  }

  static async open(path: string, rate: number): Promise<WavWriter> {
    const file = await fs.open(path, 'w', 0o600)

    await file.write(headerOf(rate, 0))

    return new WavWriter(file, rate)
  }

  async write(left: Float32Array, right: Float32Array): Promise<void> {
    const data = Buffer.alloc(left.length * CHANNELS * BYTES_PER_SAMPLE)

    for (const [channel, samples] of [left, right].entries()) {
      for (const [at, sample] of samples.entries()) {
        const value = Math.round(Math.max(-1, Math.min(1, sample)) * 32_767)

        data.writeInt16LE(value, (at * CHANNELS + channel) * BYTES_PER_SAMPLE)
      }
    }

    await this.file.write(data)
    this.bytes += data.length
  }

  async close(): Promise<void> {
    await this.file.write(headerOf(this.rate, this.bytes), 0, HEADER_BYTES, 0)
    await this.file.close()
  }
}

interface ReadParams {
  file: FileHandle
  fromSample: number

  /** Samples per channel. Past the end of the file they are silent. */
  count: number
}

/** Part of a stereo file, left channel then right. */
export async function readStereo(params: ReadParams): Promise<Float32Array<ArrayBuffer>> {
  const { file, fromSample, count } = params
  const frame = CHANNELS * BYTES_PER_SAMPLE
  const data = Buffer.alloc(count * frame)
  const samples = new Float32Array(count * CHANNELS)

  await file.read(data, 0, data.length, HEADER_BYTES + fromSample * frame)

  for (let at = 0; at < count; at += 1) {
    samples[at] = data.readInt16LE(at * frame) / 32_768
    samples[count + at] = data.readInt16LE(at * frame + BYTES_PER_SAMPLE) / 32_768
  }

  return samples
}
