// @ts-check
import { toTensor } from '../onnx/tensors.mjs'

/**
 * @typedef {object} SpeechRequest
 * @property {number} [id]
 * @property {string} modelPath
 * @property {number} [idleMs]
 * @property {ArrayBuffer} data Mono float samples at 16 kHz.
 */

/**
 * @param {import('onnxruntime-node').InferenceSession} session
 * @param {ArrayBuffer} data
 * @returns {Promise<import('onnxruntime-node').Tensor>}
 */
async function runModel(session, data) {
  const samples = new Float32Array(data)

  const output = await session.run({
    audio_waveform: toTensor(samples, [1, samples.length]),
  })

  const { blendshapes } = output

  if (!blendshapes) {
    throw new Error('The speech model returned nothing')
  }

  return blendshapes
}

/**
 * One row per frame, one column per face shape.
 * @param {import('../onnx/worker-core.mjs').WorkerCore} core
 * @param {unknown} message
 * @returns {Promise<import('../onnx/worker-core.mjs').WorkerReply>}
 */
export async function handle(core, message) {
  const request = /** @type {SpeechRequest} */ (message)
  const { id, modelPath, data, idleMs } = request

  try {
    const { value, epUsed } = await core.run({
      modelPath,
      models: [modelPath],
      execute: async ([model]) => {
        if (!model) {
          throw new Error('The speech session did not open')
        }

        return runModel(model.session, data)
      },
    })

    const tensor = /** @type {import('onnxruntime-node').Tensor} */ (value)
    const [, height = 0, width = 0] = tensor.dims
    const faces = Float32Array.from(/** @type {Float32Array} */ (tensor.data))
    const { buffer } = faces

    return {
      result: {
        type: 'result',
        id,
        epUsed,
        width,
        height,
        channels: 1,
        dtype: 'f32',
        data: buffer,
      },
      transfer: [buffer],
    }
  } finally {
    core.armIdle(idleMs)
  }
}
