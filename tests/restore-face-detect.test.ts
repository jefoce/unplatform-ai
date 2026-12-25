import { describe, expect, it, vi } from 'vitest'

import { detectFaces } from '../src/server/tools/restore/face-detect.mjs'
import { FFHQ_TEMPLATE } from '../src/server/tools/restore/face-geometry.mjs'
import { restoreFaces } from '../src/server/tools/restore/faces'
import {
  FACE_ARTIFACT_LIMIT,
  flatImage,
  gratingCrop,
  minAlpha,
  spectralPeak,
} from './lib/face-spectrum'

interface DetectRequest {
  width: number
  height: number
}

interface DetectionReply {
  result: { data: ArrayBuffer }
}

interface LayoutCase {
  width: number
  height: number
  fitWidth: number
  fitHeight: number
  offsetX: number
  offsetY: number
}

const SIDE = 640

const WIDE_16X9: LayoutCase = {
  width: 1600,
  height: 900,
  fitWidth: 640,
  fitHeight: 360,
  offsetX: 0,
  offsetY: 140,
}

const WIDE_21X9: LayoutCase = {
  width: 2100,
  height: 900,
  fitWidth: 640,
  fitHeight: 274,
  offsetX: 0,
  offsetY: 183,
}

function blankImage(width: number, height: number) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) }
}

function faceReply(face: { x: number; y: number; width: number; height: number }) {
  const data = new Float32Array(16)

  data[0] = 1
  data[1] = face.x
  data[2] = face.y
  data[3] = face.x + face.width
  data[4] = face.y + face.height

  return { result: { data: data.buffer } }
}

async function detectOn(params: LayoutCase) {
  const { width, height, fitWidth, fitHeight, offsetX, offsetY } = params
  const image = blankImage(width, height)
  const face = { x: 400, y: 180, width: 160, height: 120 }
  const scaleX = fitWidth / width
  const scaleY = fitHeight / height

  const runInfer = vi.fn(async (_request: DetectRequest): Promise<DetectionReply> => {
    return faceReply({
      x: offsetX + face.x * scaleX,
      y: offsetY + face.y * scaleY,
      width: face.width * scaleX,
      height: face.height * scaleY,
    })
  })

  const faces = await detectFaces(runInfer, 'model', image, SIDE)
  const detected = runInfer.mock.calls[0]?.[0]
  const detectedFace = faces[0]

  if (detected === undefined || detectedFace === undefined) {
    throw new Error('The detector returned no face')
  }

  return { detected, face, detectedFace }
}

describe('face detection input', () => {
  it('letterboxes a 16:9 image into the fixed square', async () => {
    const { detected, face, detectedFace } = await detectOn(WIDE_16X9)

    expect(detected.width).toBe(SIDE)
    expect(detected.height).toBe(SIDE)
    expect(detectedFace.box.y).toBeCloseTo(face.y, 0)
    expect(detectedFace.box.height).toBeCloseTo(face.height, 0)
  })

  it('letterboxes a 21:9 image into the fixed square', async () => {
    const { detected, face, detectedFace } = await detectOn(WIDE_21X9)

    expect(detected.width).toBe(SIDE)
    expect(detected.height).toBe(SIDE)
    expect(detectedFace.box.y).toBeCloseTo(face.y, 0)
    expect(detectedFace.box.height).toBeCloseTo(face.height, 0)
  })

  it('maps the box back to image pixels', async () => {
    const { face, detectedFace } = await detectOn(WIDE_16X9)

    expect(detectedFace.box.x).toBeCloseTo(face.x, 0)
    expect(detectedFace.box.width).toBeCloseTo(face.width, 0)
  })
})

describe('face restore sampling', () => {
  it('does not fold fine restored detail into a periodic grid', async () => {
    const side = 256
    const image = flatImage({ side, value: 128 })
    const scale = 0.3
    const offset = 50

    const face = {
      box: { x: offset, y: offset, width: 38, height: 38 },
      landmarks: FFHQ_TEMPLATE.map((point) => {
        return { x: point.x * scale + offset, y: point.y * scale + offset }
      }),
    }

    const result = await restoreFaces({
      image,
      detector: {
        async detect() {
          return [face]
        },
      },
      generator: {
        async run(crop) {
          return gratingCrop(crop)
        },
      },
    })

    const peak = spectralPeak(result.image, { left: 95, top: 95, size: 64 })

    console.log('face spectral peak', peak.toFixed(4))
    expect(peak).toBeLessThan(FACE_ARTIFACT_LIMIT)
    expect(minAlpha(result.image)).toBe(255)
  })
})
