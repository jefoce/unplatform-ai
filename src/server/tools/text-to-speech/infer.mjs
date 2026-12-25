// @ts-check
import { toTensor } from '../onnx/tensors.mjs'

/**
 * @typedef {import('onnxruntime-node').InferenceSession} Session
 * @typedef {import('onnxruntime-node').Tensor} Tensor
 *
 * @typedef {object} VoiceStyle
 * @property {ArrayBuffer} data
 * @property {number[]} dims
 *
 * @typedef {object} VoiceRequest
 * @property {number} [id]
 * @property {string} modelPath
 * @property {string[]} models Duration, text encoder, estimator and vocoder, in this order.
 * @property {number} [idleMs]
 * @property {number[]} textIds
 * @property {VoiceStyle} styleTtl
 * @property {VoiceStyle} styleDp
 * @property {number} steps
 * @property {number} speed
 * @property {number} sampleRate
 * @property {number} latentSamples Samples in one column of the latent.
 * @property {number} latentRows
 */

/**
 * @param {Record<string, Tensor>} output
 * @param {string} name
 * @returns {Tensor}
 */
function outputOf(output, name) {
  const tensor = output[name]

  if (!tensor) {
    throw new Error('The voice model returned nothing')
  }

  return tensor
}

/**
 * Normal noise the voice is made from.
 * @param {number} length
 * @returns {Float32Array}
 */
function noise(length) {
  return Float32Array.from({ length }, () => {
    const distance = Math.sqrt(-2 * Math.log(1 - Math.random()))

    return distance * Math.cos(2 * Math.PI * Math.random())
  })
}

/**
 * @param {VoiceStyle} style
 * @returns {Tensor}
 */
function styleTensor(style) {
  return toTensor(new Float32Array(style.data), style.dims)
}

/**
 * @param {Session[]} sessions
 * @param {VoiceRequest} request
 * @returns {Promise<Float32Array>}
 */
async function speak(sessions, request) {
  const [duration, encoder, estimator, vocoder] = sessions

  if (!duration || !encoder || !estimator || !vocoder) {
    throw new Error('The voice session did not open')
  }

  const { textIds, steps, speed, sampleRate, latentSamples, latentRows } = request
  const ids = toTensor(BigInt64Array.from(textIds.map(BigInt)), [1, textIds.length])
  const textMask = toTensor(new Float32Array(textIds.length).fill(1), [1, 1, textIds.length])
  const styleTtl = styleTensor(request.styleTtl)

  const timing = await duration.run({
    text_ids: ids,
    style_dp: styleTensor(request.styleDp),
    text_mask: textMask,
  })

  const seconds = Number(outputOf(timing, 'duration').data[0]) / speed
  const encoded = await encoder.run({ text_ids: ids, style_ttl: styleTtl, text_mask: textMask })
  const samples = Math.floor(seconds * sampleRate)
  const columns = Math.max(1, Math.ceil(samples / latentSamples))
  const dims = [1, latentRows, columns]
  const latentMask = toTensor(new Float32Array(columns).fill(1), [1, 1, columns])

  let latent = toTensor(noise(latentRows * columns), dims)

  for (let step = 0; step < steps; step += 1) {
    const next = await estimator.run({
      noisy_latent: latent,
      text_emb: outputOf(encoded, 'text_emb'),
      style_ttl: styleTtl,
      text_mask: textMask,
      latent_mask: latentMask,
      total_step: toTensor(Float32Array.of(steps), [1]),
      current_step: toTensor(Float32Array.of(step), [1]),
    })

    latent = outputOf(next, 'denoised_latent')
  }

  const voice = outputOf(await vocoder.run({ latent }), 'wav_tts')

  return Float32Array.from(/** @type {Float32Array} */ (voice.data)).slice(0, samples)
}

/**
 * One row of mono samples.
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {unknown} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
export async function handle(core, message) {
  const request = /** @type {VoiceRequest} */ (message)
  const { id, modelPath, models, idleMs } = request

  try {
    const { value, epUsed } = await core.run({
      modelPath,
      models,
      execute: async (opened) => {
        return speak(
          opened.map((model) => model.session),
          request,
        )
      },
    })

    const samples = /** @type {Float32Array} */ (value)
    const data = /** @type {ArrayBuffer} */ (samples.buffer)

    return {
      result: {
        type: 'result',
        id,
        epUsed,
        width: samples.length,
        height: 1,
        channels: 1,
        dtype: 'f32',
        data,
      },
      transfer: [data],
    }
  } finally {
    core.armIdle(idleMs)
  }
}
