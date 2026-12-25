import { clamp } from 'lodash-es'

const HEADER_BYTES = 44
const SAMPLE_BYTES = 2
const PCM = 1

/** A plain 16-bit WAV file. All channels have the same length. */
export function wavFile(channels: readonly Float32Array[], sampleRate: number): ArrayBuffer {
  const samples = channels[0]?.length ?? 0
  const frameBytes = channels.length * SAMPLE_BYTES
  const dataBytes = samples * frameBytes
  const file = new ArrayBuffer(HEADER_BYTES + dataBytes)
  const view = new DataView(file)

  const word = (at: number, text: string) => {
    for (const [index, letter] of [...text].entries()) {
      view.setUint8(at + index, letter.charCodeAt(0))
    }
  }

  word(0, 'RIFF')
  view.setUint32(4, HEADER_BYTES - 8 + dataBytes, true)
  word(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, PCM, true)
  view.setUint16(22, channels.length, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * frameBytes, true)
  view.setUint16(32, frameBytes, true)
  view.setUint16(34, SAMPLE_BYTES * 8, true)
  word(36, 'data')
  view.setUint32(40, dataBytes, true)

  for (const [channel, values] of channels.entries()) {
    for (const [index, value] of values.entries()) {
      const at = HEADER_BYTES + index * frameBytes + channel * SAMPLE_BYTES

      view.setInt16(at, Math.round(clamp(value, -1, 1) * 0x7fff), true)
    }
  }

  return file
}
