// @ts-check
import { applySimilarity } from './face-geometry.mjs'

/**
 * @typedef {import('./face-geometry.mjs').RgbaImage} RgbaImage
 */

/**
 * @param {{ box: { x: number, y: number, width: number, height: number }, landmarks: { x: number, y: number }[] }} face
 * @param {number} factor
 */
export function scaleFace(face, factor) {
  const scale = 1 / factor

  return {
    box: {
      x: face.box.x * scale,
      y: face.box.y * scale,
      width: face.box.width * scale,
      height: face.box.height * scale,
    },
    landmarks: face.landmarks.map((point) => {
      return { x: point.x * scale, y: point.y * scale }
    }),
  }
}

/**
 * @param {{ box: { width: number, height: number } }} face
 * @param {number} minPx
 * @returns {boolean}
 */
export function isLargeEnough(face, minPx) {
  return face.box.width >= minPx && face.box.height >= minPx
}

/**
 * @param {{ transform: import('./face-geometry.mjs').Similarity, side: number, image: RgbaImage }} params
 */
export function faceBounds(params) {
  const { transform, side, image } = params
  const corners = [
    { x: 0, y: 0 },
    { x: side, y: 0 },
    { x: 0, y: side },
    { x: side, y: side },
  ].map((point) => {
    return applySimilarity(point, transform)
  })
  const xs = corners.map((point) => {
    return point.x
  })
  const ys = corners.map((point) => {
    return point.y
  })

  return {
    left: Math.max(0, Math.floor(Math.min(...xs)) - 1),
    top: Math.max(0, Math.floor(Math.min(...ys)) - 1),
    right: Math.min(image.width, Math.ceil(Math.max(...xs)) + 1),
    bottom: Math.min(image.height, Math.ceil(Math.max(...ys)) + 1),
  }
}
