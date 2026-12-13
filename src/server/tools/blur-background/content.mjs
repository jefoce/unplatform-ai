// @ts-check

/**
 * @typedef {object} ContentRect
 * @property {number} left
 * @property {number} top
 * @property {number} width
 * @property {number} height
 */

/**
 * @typedef {object} FloatMap
 * @property {Float32Array} data
 * @property {number} width
 * @property {number} height
 */

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clampInt(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

/**
 * Maps the content rectangle from the model input space to the output space.
 * @param {ContentRect} rect
 * @param {number} fromWidth
 * @param {number} fromHeight
 * @param {number} toWidth
 * @param {number} toHeight
 * @returns {ContentRect}
 */
export function scaleRect(rect, fromWidth, fromHeight, toWidth, toHeight) {
  const left = clampInt(Math.round((rect.left * toWidth) / fromWidth), 0, toWidth - 1)
  const top = clampInt(Math.round((rect.top * toHeight) / fromHeight), 0, toHeight - 1)
  const right = clampInt(
    Math.round(((rect.left + rect.width) * toWidth) / fromWidth),
    left + 1,
    toWidth,
  )
  const bottom = clampInt(
    Math.round(((rect.top + rect.height) * toHeight) / fromHeight),
    top + 1,
    toHeight,
  )

  return { left, top, width: right - left, height: bottom - top }
}

/**
 * Copies the content rectangle out of a depth map, without resizing.
 * @param {FloatMap} map
 * @param {ContentRect} rect
 * @returns {FloatMap}
 */
export function cropMap(map, rect) {
  const data = new Float32Array(rect.width * rect.height)

  for (let y = 0; y < rect.height; y += 1) {
    const source = (rect.top + y) * map.width + rect.left
    const target = y * rect.width

    data.set(map.data.subarray(source, source + rect.width), target)
  }

  return { data, width: rect.width, height: rect.height }
}
