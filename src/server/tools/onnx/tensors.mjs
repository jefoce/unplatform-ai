// @ts-check
import * as ort from 'onnxruntime-node'

/**
 * Float data becomes a float tensor, bytes become a uint8 tensor.
 * @param {Float32Array | Uint8Array} data
 * @param {readonly number[]} dims
 * @returns {import('onnxruntime-node').Tensor}
 */
export function toTensor(data, dims) {
  if (data instanceof Uint8Array) {
    return new ort.Tensor('uint8', data, dims)
  }

  return new ort.Tensor('float32', data, dims)
}
