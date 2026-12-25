// @ts-check
import { open } from 'node:fs/promises'

import { onnxModuleSpecifier } from '../onnx/onnx-module.mjs'
import { readTokens, tokensToWords } from './transducer.mjs'
import { readVocabulary } from './vocabulary.mjs'

/** @type {typeof import('onnxruntime-node')} */
const ort = await import(onnxModuleSpecifier())

const BYTES_PER_SAMPLE = 2

/**
 * @typedef {object} TranscribeRequest
 * @property {number} id
 * @property {string} featuresPath
 * @property {string} encoderPath
 * @property {string} decoderPath
 * @property {string} vocabularyPath
 * @property {string} soundPath File with 16 kHz mono 16-bit samples
 * @property {number} fromByte
 * @property {number} sampleCount
 */

/**
 * Reads one stretch of the sound. The file stays on disk, so a long recording costs no memory.
 * @param {TranscribeRequest} request
 * @returns {Promise<Float32Array>}
 */
async function readSamples(request) {
  const { soundPath, fromByte, sampleCount } = request
  const bytes = Buffer.alloc(sampleCount * BYTES_PER_SAMPLE)
  const file = await open(soundPath, 'r')

  try {
    const { bytesRead } = await file.read(bytes, 0, bytes.length, fromByte)
    const samples = new Float32Array(Math.floor(bytesRead / BYTES_PER_SAMPLE))

    for (let at = 0; at < samples.length; at += 1) {
      samples[at] = bytes.readInt16LE(at * BYTES_PER_SAMPLE) / 32768
    }

    return samples
  } finally {
    await file.close()
  }
}

/**
 * @param {import('../onnx/worker-core.mjs').ModelSession[]} sessions
 * @param {Float32Array} samples
 */
async function encode(sessions, samples) {
  const [features, encoder] = sessions

  if (!features || !encoder) {
    throw new Error('The captions model did not open')
  }

  const spectrum = await features.session.run({
    waveforms: new ort.Tensor('float32', samples, [1, samples.length]),
    waveforms_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(samples.length)]), [1]),
  })

  if (!spectrum.features || !spectrum.features_lens) {
    throw new Error('The captions model read no sound')
  }

  const encoded = await encoder.session.run({
    audio_signal: spectrum.features,
    length: spectrum.features_lens,
  })

  const { outputs, encoded_lengths: lengths } = encoded

  if (!outputs || !lengths) {
    throw new Error('The captions model gave no answer')
  }

  const [, width = 0, steps = 0] = outputs.dims
  const length = Math.min(steps, Number(lengths.data[0]))

  return { data: /** @type {Float32Array} */ (outputs.data), width, steps, length }
}

/**
 * Words of one stretch of sound. Times count from its start, in seconds.
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {unknown} message
 */
export async function handle(core, message) {
  const request = /** @type {TranscribeRequest} */ (message)
  const { id, featuresPath, encoderPath, decoderPath, vocabularyPath } = request
  const vocabulary = await readVocabulary(vocabularyPath)

  const { value, epUsed } = await core.run({
    modelPath: encoderPath,
    models: [featuresPath, encoderPath, decoderPath],
    execute: async (sessions) => {
      const decoder = sessions[2]

      if (!decoder) {
        throw new Error('The captions model did not open')
      }

      const sound = await encode(sessions, await readSamples(request))
      const tokens = await readTokens({ ort, session: decoder.session, sound, vocabulary })

      return tokensToWords(tokens, vocabulary)
    },
  })

  return { result: { type: 'words', id, words: value, epUsed } }
}
