// @ts-check
const IMAGENET_MEAN = [0.485, 0.456, 0.406]
const IMAGENET_STD = [0.229, 0.224, 0.225]

/**
 * @typedef {object} TensorPixels
 * @property {number} width
 * @property {number} height
 * @property {number} channels
 * @property {string} [normalization]
 * @property {ArrayBuffer | ArrayBufferView} data
 */

/**
 * NCHW float32 input from the RGB bytes in a worker message.
 * The bytes arrive as an ArrayBuffer after the transfer, never as an indexable view.
 * @param {TensorPixels} input
 * @returns {Float32Array}
 */
export function inputTensorData(input) {
  const { width, height, channels, normalization } = input
  const pixels = ArrayBuffer.isView(input.data)
    ? new Uint8Array(input.data.buffer, input.data.byteOffset, input.data.byteLength)
    : new Uint8Array(input.data)
  const plane = width * height
  const data = new Float32Array(plane * 3)
  const isImagenet = normalization === 'imagenet'

  for (let index = 0; index < plane; index += 1) {
    const base = index * channels

    for (let channel = 0; channel < 3; channel += 1) {
      const value = (pixels[base + channel] ?? 0) / 255

      data[plane * channel + index] = isImagenet
        ? (value - (IMAGENET_MEAN[channel] ?? 0)) / (IMAGENET_STD[channel] ?? 1)
        : value - 0.5
    }
  }

  return data
}
