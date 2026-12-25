// @ts-check
import { onnxModuleSpecifier } from '../onnx/onnx-module.mjs'
import { frameCount, read, soundOf, spectrumOf } from './fourier.mjs'

/** @type {typeof import('onnxruntime-node')} */
const ort = await import(onnxModuleSpecifier())

const CHANNELS = 2
const SPECTRUM_ROWS = 1025

/**
 * @typedef {import('onnxruntime-node').InferenceSession} Session
 *
 * @typedef {object} SeparateRequest
 * @property {number} id
 * @property {string} modelPath
 * @property {'waves' | 'spectrum'} input What the model reads
 * @property {number} parts Sounds the model returns
 * @property {ArrayBuffer} samples Left channel, then right, 32-bit
 */

/**
 * This model reads both channels as they are.
 * @param {Session} session
 * @param {Float32Array} samples
 */
async function runWaves(session, samples) {
  const length = samples.length / CHANNELS
  const output = await session.run({
    mix: new ort.Tensor('float32', samples, [1, CHANNELS, length]),
  })

  return /** @type {Float32Array} */ (output.stems?.data)
}

/**
 * How much of every spot of the spectrum belongs to each part. The shares add up to one.
 * @param {Float32Array} spectra Part after part, each real then imaginary
 * @param {number} parts
 * @returns {Float32Array[]}
 */
function sharesOf(spectra, parts) {
  const size = spectra.length / parts
  const half = size / 2
  const shares = Array.from({ length: parts }, () => new Float32Array(half))

  for (let at = 0; at < half; at += 1) {
    let total = 1e-12

    for (let part = 0; part < parts; part += 1) {
      const power =
        read(spectra, part * size + at) ** 2 + read(spectra, part * size + half + at) ** 2

      total += power
      shares[part]?.set([power], at)
    }

    for (const share of shares) {
      share[at] = read(share, at) / total
    }
  }

  return shares
}

/**
 * @param {Float32Array} spectrum
 * @param {Float32Array} share
 */
function weighted(spectrum, share) {
  return spectrum.map((value, at) => {
    return value * read(share, at % share.length)
  })
}

/**
 * Middle and difference of the stereo picture.
 * @param {Float32Array} samples Left channel, then right
 */
function middleAndSide(samples) {
  const length = samples.length / CHANNELS
  const middle = new Float32Array(length)
  const side = new Float32Array(length)

  for (let at = 0; at < length; at += 1) {
    const left = read(samples, at)
    const right = read(samples, length + at)

    middle[at] = (left + right) / 2
    side[at] = (left - right) / 2
  }

  return { middle, side }
}

/**
 * The difference between left and right, shared out the same way as the middle.
 * @param {Float32Array} side
 * @param {Float32Array} spectra
 * @param {number} parts
 * @returns {Float32Array[]}
 */
function sidesOf(side, spectra, parts) {
  if (side.every((value) => value === 0)) {
    return Array.from({ length: parts }, () => side)
  }

  const spectrum = spectrumOf(side)

  return sharesOf(spectra, parts).map((share) => {
    return soundOf(weighted(spectrum, share), side.length)
  })
}

/**
 * This model reads the spectrum of one channel, so it hears the middle of the stereo picture.
 * One run instead of one for each side.
 * @param {Session} session
 * @param {Float32Array} samples
 * @param {number} parts
 */
async function runSpectrum(session, samples, parts) {
  const { middle, side } = middleAndSide(samples)
  const { length } = middle
  const frames = frameCount(length)

  const output = await session.run({
    mix_spec: new ort.Tensor('float32', spectrumOf(middle), [1, 2, SPECTRUM_ROWS, frames]),
  })
  const spectra = /** @type {Float32Array} */ (output.stems_spec?.data)
  const size = spectra.length / parts
  const result = new Float32Array(parts * samples.length)

  for (const [part, ownSide] of sidesOf(side, spectra, parts).entries()) {
    const own = soundOf(spectra.subarray(part * size, (part + 1) * size), length)
    const start = part * samples.length

    for (let at = 0; at < length; at += 1) {
      result[start + at] = read(own, at) + read(ownSide, at)
      result[start + length + at] = read(own, at) - read(ownSide, at)
    }
  }

  return result
}

/**
 * Splits one stretch of sound. The answer holds part after part, each left then right.
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {unknown} message
 */
export async function handle(core, message) {
  const { id, modelPath, input, parts, samples } = /** @type {SeparateRequest} */ (message)
  const sound = new Float32Array(samples)

  const { value, epUsed } = await core.run({
    modelPath,
    models: [modelPath],
    execute: async ([model]) => {
      if (!model) {
        throw new Error('The model did not open')
      }

      if (input === 'waves') {
        return runWaves(model.session, sound)
      }

      return runSpectrum(model.session, sound, parts)
    },
  })

  // A view may be part of a larger buffer, and only whole buffers can be sent.
  const data = Float32Array.from(/** @type {Float32Array} */ (value)).buffer

  return { result: { type: 'parts', id, data, epUsed }, transfer: [data] }
}
