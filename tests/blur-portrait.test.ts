import { describe, expect, it } from 'vitest'

import {
  blurPixels,
  type DepthMap,
  focusBandPixels,
  type RgbaImage,
} from '@/server/tools/blur-background/engine'

const WIDTH = 160
const HEIGHT = 160
const SUBJECT_LEFT = 40
const SUBJECT_TOP = 40
const SUBJECT_RIGHT = 120
const SUBJECT_BOTTOM = 120
const SUBJECT_COLOR: [number, number, number] = [30, 80, 190]

function isSubject(x: number, y: number): boolean {
  return x >= SUBJECT_LEFT && x < SUBJECT_RIGHT && y >= SUBJECT_TOP && y < SUBJECT_BOTTOM
}

function isInnerSubject(x: number, y: number): boolean {
  return (
    x >= SUBJECT_LEFT + 2 && x < SUBJECT_RIGHT - 2 && y >= SUBJECT_TOP + 2 && y < SUBJECT_BOTTOM - 2
  )
}

function isCellWhite(x: number, y: number): boolean {
  return ((x >> 3) + (y >> 3)) % 2 === 1
}

interface PortraitScene {
  image: RgbaImage
  depth: DepthMap
  subject: DepthMap
}

function portraitScene(): PortraitScene {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)
  const depthData = new Float32Array(WIDTH * HEIGHT)
  const subjectData = new Float32Array(WIDTH * HEIGHT)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const index = y * WIDTH + x
      const pixel = index * 4

      if (isSubject(x, y)) {
        data[pixel] = SUBJECT_COLOR[0]
        data[pixel + 1] = SUBJECT_COLOR[1]
        data[pixel + 2] = SUBJECT_COLOR[2]
        depthData[index] = 0.9
        subjectData[index] = 1
      } else {
        const value = isCellWhite(x, y) ? 255 : 0

        data[pixel] = value
        data[pixel + 1] = value
        data[pixel + 2] = value
        depthData[index] = 0.1
      }

      data[pixel + 3] = 255
    }
  }

  return {
    image: { data, width: WIDTH, height: HEIGHT },
    depth: { data: depthData, width: WIDTH, height: HEIGHT },
    subject: { data: subjectData, width: WIDTH, height: HEIGHT },
  }
}

function channelAt(image: RgbaImage, x: number, y: number): [number, number, number] {
  const pixel = (y * image.width + x) * 4

  return [image.data[pixel] ?? 0, image.data[pixel + 1] ?? 0, image.data[pixel + 2] ?? 0]
}

function channelDiff(source: RgbaImage, result: RgbaImage, x: number, y: number): number {
  const left = channelAt(source, x, y)
  const right = channelAt(result, x, y)

  return Math.abs(left[0] - right[0]) + Math.abs(left[1] - right[1]) + Math.abs(left[2] - right[2])
}

function meanColor(image: RgbaImage, points: [number, number][]): [number, number, number] {
  let red = 0
  let green = 0
  let blue = 0

  for (const [x, y] of points) {
    const color = channelAt(image, x, y)

    red += color[0]
    green += color[1]
    blue += color[2]
  }

  const count = Math.max(1, points.length)

  return [red / count, green / count, blue / count]
}

function ringPoints(): [number, number][] {
  const points: [number, number][] = []

  for (let x = SUBJECT_LEFT; x < SUBJECT_RIGHT; x += 1) {
    points.push([x, SUBJECT_TOP - 6], [x, SUBJECT_BOTTOM + 5])
  }

  for (let y = SUBJECT_TOP; y < SUBJECT_BOTTOM; y += 1) {
    points.push([SUBJECT_LEFT - 6, y], [SUBJECT_RIGHT + 5, y])
  }

  return points
}

function linear(value: number): number {
  const channel = value / 255

  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

function labCurve(value: number): number {
  return value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116
}

function toLab(color: [number, number, number]): [number, number, number] {
  const red = linear(color[0])
  const green = linear(color[1])
  const blue = linear(color[2])
  const x = (red * 0.4124 + green * 0.3576 + blue * 0.1805) / 0.95047
  const y = red * 0.2126 + green * 0.7152 + blue * 0.0722
  const z = (red * 0.0193 + green * 0.1192 + blue * 0.9505) / 1.08883

  return [
    116 * labCurve(y) - 16,
    500 * (labCurve(x) - labCurve(y)),
    200 * (labCurve(y) - labCurve(z)),
  ]
}

function deltaE(left: [number, number, number], right: [number, number, number]): number {
  const a = toLab(left)
  const b = toLab(right)

  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

describe('portrait blur', () => {
  it('keeps the centered subject sharp and blurs the background', async () => {
    const scene = portraitScene()

    const data = await blurPixels({
      image: scene.image,
      depth: scene.depth,
      subject: scene.subject,
      strength: 100,
    })

    const result: RgbaImage = { data, width: WIDTH, height: HEIGHT }
    let subjectDiff = 0
    let backgroundDiff = 0
    let backgroundCount = 0

    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        if (isInnerSubject(x, y)) {
          subjectDiff += channelDiff(scene.image, result, x, y)
        }

        if (!isSubject(x, y)) {
          backgroundDiff += channelDiff(scene.image, result, x, y)
          backgroundCount += 1
        }
      }
    }

    expect(subjectDiff).toBe(0)
    expect(backgroundDiff / backgroundCount).toBeGreaterThan(10)
  })

  it('separates the blurred background from the subject color at the ring', async () => {
    const scene = portraitScene()

    const data = await blurPixels({
      image: scene.image,
      depth: scene.depth,
      subject: scene.subject,
      strength: 100,
    })

    const result: RgbaImage = { data, width: WIDTH, height: HEIGHT }
    const subject = meanColor(result, [[WIDTH / 2, HEIGHT / 2]])
    const ring = meanColor(result, ringPoints())

    expect(deltaE(subject, ring)).toBeGreaterThanOrEqual(10)
  })

  it('keeps every far background row at the same mean brightness', async () => {
    const scene = portraitScene()

    const data = await blurPixels({
      image: scene.image,
      depth: scene.depth,
      subject: scene.subject,
      strength: 100,
    })

    const rows: number[] = []

    for (let y = SUBJECT_BOTTOM + 10; y < HEIGHT; y += 1) {
      let sum = 0

      for (let x = 0; x < WIDTH; x += 1) {
        sum += data[(y * WIDTH + x) * 4] ?? 0
      }

      rows.push(sum / WIDTH)
    }

    expect(Math.max(...rows) - Math.min(...rows)).toBeLessThanOrEqual(1.5)
  })

  it('keeps the far region sharper when focus is far', async () => {
    const scene = portraitScene()

    const far = await blurPixels({
      image: scene.image,
      depth: scene.depth,
      strength: 100,
      focus: 100,
    })

    const near = await blurPixels({
      image: scene.image,
      depth: scene.depth,
      strength: 100,
      focus: 0,
    })

    const farImage: RgbaImage = { data: far, width: WIDTH, height: HEIGHT }
    const nearImage: RgbaImage = { data: near, width: WIDTH, height: HEIGHT }

    expect(gradientEnergy(farImage)).toBeGreaterThan(gradientEnergy(nearImage))
  })
})

describe('blur focus range', () => {
  it('clamps a focus outside the slider range', async () => {
    const scene = portraitScene()

    const near = await blurPixels({
      image: scene.image,
      depth: scene.depth,
      strength: 100,
      focus: 0,
    })

    const belowNear = await blurPixels({
      image: scene.image,
      depth: scene.depth,
      strength: 100,
      focus: -25,
    })

    const far = await blurPixels({
      image: scene.image,
      depth: scene.depth,
      strength: 100,
      focus: 100,
    })

    const aboveFar = await blurPixels({
      image: scene.image,
      depth: scene.depth,
      strength: 100,
      focus: 125,
    })

    expect(belowNear.equals(near)).toBe(true)
    expect(aboveFar.equals(far)).toBe(true)
  })
})

describe('blur focus band', () => {
  it('draws a soft contour along the focus band edge', () => {
    const scene = portraitScene()

    const band = focusBandPixels({
      depth: scene.depth,
      width: WIDTH,
      height: HEIGHT,
      focus: 0.9,
    })

    expect(band[(80 * WIDTH + 40) * 4 + 3]).toBeGreaterThan(0)
    expect(band[(80 * WIDTH + 80) * 4 + 3]).toBe(0)
    expect(band[(10 * WIDTH + 10) * 4 + 3]).toBe(0)
  })
})

function gradientEnergy(image: RgbaImage): number {
  let total = 0

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = WIDTH / 2 + 1; x < WIDTH; x += 1) {
      const left = image.data[(y * WIDTH + x - 1) * 4] ?? 0
      const right = image.data[(y * WIDTH + x) * 4] ?? 0

      total += Math.abs(left - right)
    }
  }

  return total
}
