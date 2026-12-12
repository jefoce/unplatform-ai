// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  FACE_ARTIFACT_RATIO_LIMIT,
  FACE_FIXTURE,
  FACE_FIXTURE_16X9,
  FACE_MIN_COUNT,
  faceArtifactCheck,
  faceCountCheck,
} from '../scripts/lib/engine-faces.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SMOKE = fs.readFileSync(path.join(ROOT, 'scripts/engines-smoke.mjs'), 'utf8')
const README = fs.readFileSync(path.join(ROOT, 'tests/fixtures/engines/README.md'), 'utf8')
const REAL_HOME = process.env.UPAI_REAL_HOME ?? os.homedir()

const YUNET_MODEL = path.join(
  REAL_HOME,
  '.unplatform-ai/models/yunet/face_detection_yunet_2023mar.onnx',
)

const hasYunet = fs.existsSync(YUNET_MODEL)

/**
 * 64 px test image with one 0.2 cyc/px grating at the given amplitude.
 */
function gratingImage(amplitude: number): {
  width: number
  height: number
  data: Uint8ClampedArray
} {
  const side = 64
  const data = new Uint8ClampedArray(side * side * 4)

  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const value = Math.round(128 + amplitude * Math.sin(2 * Math.PI * 0.2 * x))
      const index = (y * side + x) * 4

      data[index] = value
      data[index + 1] = value
      data[index + 2] = value
      data[index + 3] = 255
    }
  }

  return { width: side, height: side, data }
}

describe('engines smoke face fixture', () => {
  it('points the Faces entry at the documented photo', () => {
    expect(FACE_FIXTURE).toBe(path.join(ROOT, 'tests/fixtures/engines/photo.jpg'))
    expect(FACE_FIXTURE_16X9).toBe(path.join(ROOT, 'tests/fixtures/engines/face-16x9.jpg'))
    expect(fs.existsSync(FACE_FIXTURE)).toBe(true)
    expect(fs.existsSync(FACE_FIXTURE_16X9)).toBe(true)
    expect(README).toContain('photo.jpg')
    expect(README).toContain('face-16x9.jpg')
    expect(README).toContain('Provenance')
    expect(SMOKE).toContain('FACE_FIXTURE')
    expect(SMOKE).toContain('FACE_PHOTO')
    expect(SMOKE).toContain('faceCountCheck')
    expect(SMOKE).toContain('faceArtifactCheck')
    expect(SMOKE).toContain('runFacesModel')
    expect(SMOKE).toContain('detector.detect(image)')

    const faceDetect = SMOKE.slice(
      SMOKE.indexOf('async function runFaceDetectModel'),
      SMOKE.indexOf('async function runFacesModel'),
    )

    expect(faceDetect).toContain('output: `${faces.length} faces`')
  })

  it('requires at least one face', () => {
    expect(FACE_MIN_COUNT).toBe(1)
    expect(faceCountCheck(0)).toEqual({ pass: false, detail: 'no face found on photo.jpg' })

    expect(faceCountCheck(0, FACE_FIXTURE_16X9)).toEqual({
      pass: false,
      detail: 'no face found on face-16x9.jpg',
    })

    expect(faceCountCheck(1)).toEqual({ pass: true, detail: '1 faces' })
  })

  it('flags a periodic restored face and passes an unchanged one', () => {
    const source = gratingImage(20)
    const noisy = gratingImage(80)

    expect(FACE_ARTIFACT_RATIO_LIMIT).toBeGreaterThan(1)
    expect(faceArtifactCheck({ x: 0, y: 0, size: 32 }, source, source).pass).toBe(true)
    expect(faceArtifactCheck({ x: 0, y: 0, size: 32 }, source, noisy).pass).toBe(false)
  })
})

describe('face detector on the fixture', () => {
  it.skipIf(!hasYunet)('detects at least one face in both face fixtures', async () => {
    const [{ createFaceDetector }, { decodeRgba }, { modelPool }] = await Promise.all([
      import('@/server/tools/restore/session'),
      import('@/server/tools/restore/image'),
      import('@/server/tools/onnx/model-pool'),
    ])

    try {
      const detector = createFaceDetector({ modelPath: YUNET_MODEL })

      for (const fixture of [FACE_FIXTURE, FACE_FIXTURE_16X9]) {
        const image = await decodeRgba(fixture)
        const faces = await detector.detect(image)

        expect(faces.length, fixture).toBeGreaterThanOrEqual(FACE_MIN_COUNT)
      }
    } finally {
      await modelPool.close()
    }
  })
})
