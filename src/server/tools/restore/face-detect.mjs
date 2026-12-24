// @ts-check
import { rgbBytes } from '../onnx/image-bytes.mjs'
import { resizeRaw } from '../onnx/image-decode.mjs'
import { featherMask, shrinkMask } from '../onnx/mask-ops.mjs'
import { faceDetectLayout, letterboxImage } from './face-detect-layout.mjs'

/**
 * @typedef {import('./face-geometry.mjs').RgbaImage} RgbaImage
 */

/**
 * @param {RgbaImage} image
 * @param {number} maxSide
 * @returns {Promise<{ image: RgbaImage, factor: number }>}
 */
export async function detectionInput(image, maxSide) {
  const longSide = Math.max(image.width, image.height)

  if (longSide <= maxSide) {
    return { image, factor: 1 }
  }

  const factor = maxSide / longSide
  const resized = await resizeRaw(
    image.data,
    image.width,
    image.height,
    4,
    Math.round(image.width * factor),
    Math.round(image.height * factor),
  )

  return { image: resized, factor }
}

/**
 * @param {{ side: number, erode: number, feather: number }} params
 * @returns {Uint8Array}
 */
export function faceMask(params) {
  const { side, erode, feather } = params
  const mask = new Uint8Array(side * side).fill(255)
  const shrunk = shrinkMask({ mask, width: side, height: side, px: erode })

  return featherMask({ mask: shrunk, width: side, height: side, px: feather })
}

/**
 * @param {(message: any) => Promise<any>} runInfer
 * @param {string} modelPath
 * @param {RgbaImage} image
 * @param {number} side
 * @returns {Promise<{ box: { x: number, y: number, width: number, height: number }, landmarks: { x: number, y: number }[] }[]>}
 */
export async function detectFaces(runInfer, modelPath, image, side) {
  // YuNet takes only a fixed square. Letterbox it so a 16:9 face keeps its shape.
  const layout = faceDetectLayout(image.width, image.height, side)
  const fitted = await resizeRaw(
    image.data,
    image.width,
    image.height,
    4,
    layout.fitWidth,
    layout.fitHeight,
  )
  const input = letterboxImage(fitted, side, layout)
  const reply = await runInfer({
    kind: 'yunet',
    modelPath,
    width: side,
    height: side,
    data: rgbBytes(input).buffer,
    size: side,
  })
  const data = new Float32Array(reply.result.data)
  const count = Math.round(data[0] ?? 0)
  const scale = { x: image.width / layout.fitWidth, y: image.height / layout.fitHeight }
  const faces = []

  for (let index = 0; index < count; index += 1) {
    const base = 1 + index * 15
    const x1 = data[base] ?? 0
    const y1 = data[base + 1] ?? 0
    const x2 = data[base + 2] ?? 0
    const y2 = data[base + 3] ?? 0
    const landmarks = []

    for (let point = 0; point < 5; point += 1) {
      landmarks.push({
        x: data[base + 5 + point * 2] ?? 0,
        y: data[base + 6 + point * 2] ?? 0,
      })
    }

    faces.push({
      box: { x: x1, y: y1, width: x2 - x1, height: y2 - y1 },
      landmarks,
    })
  }

  return faces.map((face) => {
    return {
      box: {
        x: (face.box.x - layout.offsetX) * scale.x,
        y: (face.box.y - layout.offsetY) * scale.y,
        width: face.box.width * scale.x,
        height: face.box.height * scale.y,
      },
      landmarks: face.landmarks.map((point) => {
        return {
          x: (point.x - layout.offsetX) * scale.x,
          y: (point.y - layout.offsetY) * scale.y,
        }
      }),
    }
  })
}
