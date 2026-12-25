// @ts-check

/**
 * @typedef {Uint8Array | Uint8ClampedArray} Pixels
 * @typedef {{ width: number, height: number, channels: 3 | 4 }} Picture
 * @typedef {{ distortion: number, aberration: number, shiftX: number, shiftY: number }} Lens Sliders from 0 to 100, shifts in pixels.
 * @typedef {{ bend: number, zoom: number }} Ray
 */

/** Barrel bend at slider 100, as a share of the half diagonal. */
const BEND = 0.12

/** Gap between red and blue in the corner at slider 100, as a share of the half diagonal. */
const FRINGE = 0.014

/**
 * Bend and zoom of red, green and blue. The corners stay inside the picture, so no edge
 * opens up. The browser preview draws with the same numbers.
 * @param {Lens} lens
 * @param {{ width: number, height: number }} size
 * @returns {readonly [Ray, Ray, Ray]}
 * @public
 */
export function lensRays(lens, size) {
  const bend = (BEND * lens.distortion) / 100
  const fringe = (FRINGE * lens.aberration) / 100
  const shift = Math.max(Math.abs(lens.shiftX) / size.width, Math.abs(lens.shiftY) / size.height)
  const zoom = (1 - shift * 2) / (1 + bend)

  return [
    { bend, zoom },
    { bend, zoom: zoom * (1 - fringe / 2) },
    { bend, zoom: zoom * (1 - fringe) },
  ]
}

/**
 * Where every column of one row reads the source.
 * @typedef {{ index: Int32Array, right: Float32Array, down: Float32Array }} RowPlaces
 */

/**
 * @param {RowPlaces} places
 * @param {{ picture: Picture, y: number, ray: Ray, shiftX: number, shiftY: number }} row
 * @returns {void}
 */
function placeRow(places, row) {
  const { picture, ray, shiftX, shiftY } = row
  const { width, height, channels } = picture
  const { index, right, down } = places
  const middleX = (width - 1) / 2
  const middleY = (height - 1) / 2
  const share = 1 / (middleX * middleX + middleY * middleY)
  const away = row.y - middleY
  const awayShare = away * away * share
  const lastX = width - 1.001
  const lastY = height - 1.001

  for (let x = 0; x < width; x += 1) {
    const across = x - middleX
    const scale = ray.zoom * (1 + ray.bend * (across * across * share + awayShare))
    const sourceX = Math.max(0, Math.min(lastX, middleX + across * scale + shiftX))
    const sourceY = Math.max(0, Math.min(lastY, middleY + away * scale + shiftY))
    const left = sourceX | 0
    const top = sourceY | 0

    index[x] = (top * width + left) * channels
    right[x] = sourceX - left
    down[x] = sourceY - top
  }
}

/**
 * @param {Pixels} from
 * @param {Uint8Array} to
 * @param {{ places: RowPlaces, out: number, stride: number, channel: number, channels: number }} step
 * @returns {void}
 */
function readRow(from, to, step) {
  const { places, stride, channel, channels } = step
  const { index, right, down } = places

  for (let x = 0, out = step.out + channel; x < index.length; x += 1, out += channels) {
    const at = (index[x] ?? 0) + channel
    const mixX = right[x] ?? 0
    const upperLeft = from[at] ?? 0
    const lowerLeft = from[at + stride] ?? 0
    const upper = upperLeft + ((from[at + channels] ?? 0) - upperLeft) * mixX
    const lower = lowerLeft + ((from[at + stride + channels] ?? 0) - lowerLeft) * mixX

    to[out] = upper + (lower - upper) * (down[x] ?? 0) + 0.5
  }
}

/**
 * Barrel bend, colour fringes that grow to the corners, and the shake of the film gate.
 * @param {Pixels} from
 * @param {Uint8Array} to
 * @param {Picture} picture
 * @param {Lens} lens
 * @returns {void}
 */
export function bendPicture(from, to, picture, lens) {
  const { width, height, channels } = picture
  const { shiftX, shiftY } = lens
  const [red, green, blue] = lensRays(lens, picture)
  const isSplit = lens.aberration > 0
  const stride = width * channels

  const places = {
    index: new Int32Array(width),
    right: new Float32Array(width),
    down: new Float32Array(width),
  }

  for (let y = 0; y < height; y += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      // Alpha follows green, the middle of the three.
      const ray = [red, green, blue, green][channel] ?? green

      if (channel === 0 || isSplit) {
        placeRow(places, { picture, y, ray, shiftX, shiftY })
      }

      readRow(from, to, { places, out: y * stride, stride, channel, channels })
    }
  }
}
