import { describe, expect, it } from 'vitest'

import { CAMERA_PRESETS, FRAMING_PRESETS } from '../src/core/scene/builtin-presets'
import {
  CAMERA_EASES,
  cameraAt,
  type CameraMove,
  easeProgress,
  type Vec3,
} from '../src/core/scene/camera-moves'

const framing = {
  target: [0, 1, 0] as Vec3,
  distance: 4,
  azimuthDeg: 0,
  elevationDeg: 0,
  fovDeg: 30,
}

function at(move: Partial<CameraMove>, progress: number) {
  return cameraAt({
    framing,
    move: { kind: 'static', amount: 0, ease: 'linear', shake: 0, ...move },
    progress,
    seconds: progress * 5,
  })
}

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

describe('camera moves', () => {
  it.each(CAMERA_EASES)('%s starts at 0, ends at 1 and never goes back', (ease) => {
    let last = 0

    expect(easeProgress(ease, 0)).toBe(0)
    expect(easeProgress(ease, 1)).toBe(1)

    for (let step = 0; step <= 50; step += 1) {
      const value = easeProgress(ease, step / 50)

      expect(value).toBeGreaterThanOrEqual(last)
      last = value
    }
  })

  it('starts every preset on the framing unless it shakes', () => {
    for (const preset of CAMERA_PRESETS) {
      if (preset.move.shake > 0) {
        continue
      }

      const state = cameraAt({ framing, move: preset.move, progress: 0, seconds: 0 })

      expect(distance(state.position, [0, 1, 4]), preset.id).toBeCloseTo(0)
      expect(distance(state.target, framing.target), preset.id).toBeCloseTo(0)
      expect(state.fovDeg, preset.id).toBeCloseTo(30)
    }
  })

  it('dollies toward the subject and stops before it', () => {
    expect(at({ kind: 'dolly', amount: 1 }, 1).position[2]).toBeCloseTo(3)
    expect(at({ kind: 'dolly', amount: 100 }, 1).position[2]).toBeCloseTo(0.5)
    expect(at({ kind: 'dolly', amount: 100 }, 0.5).position[2]).toBeCloseTo(2.25)
  })

  it('keeps the distance on an orbit and closes a full turn', () => {
    const half = at({ kind: 'orbit', amount: 360 }, 0.5)
    const full = at({ kind: 'orbit', amount: 360 }, 1)

    expect(distance(half.position, framing.target)).toBeCloseTo(4)
    expect(half.position[2]).toBeCloseTo(-4)
    expect(full.position[2]).toBeCloseTo(4)
  })

  it('pans right and tilts up for positive amounts, without moving', () => {
    const pan = at({ kind: 'pan', amount: 30 }, 1)
    const tilt = at({ kind: 'tilt', amount: 20 }, 1)

    expect(pan.position).toEqual(at({}, 0).position)
    expect(pan.target[0]).toBeGreaterThan(0)
    expect(tilt.position).toEqual(at({}, 0).position)
    expect(tilt.target[1]).toBeGreaterThan(1)
  })

  it('holds the subject size in a dolly zoom', () => {
    const expected = Math.tan((30 * Math.PI) / 360) * 4

    for (const progress of [0, 0.5, 1]) {
      const state = at({ kind: 'dolly-zoom', amount: 2 }, progress)
      const reach = distance(state.position, state.target)

      expect(Math.tan((state.fovDeg * Math.PI) / 360) * reach).toBeCloseTo(expected)
    }
  })

  it('zooms by the factor and gives the same handheld frame twice', () => {
    const zoomed = at({ kind: 'zoom', amount: 2 }, 1)
    const ratio = Math.tan((30 * Math.PI) / 360) / Math.tan((zoomed.fovDeg * Math.PI) / 360)

    expect(ratio).toBeCloseTo(2)
    expect(at({ shake: 0.7 }, 0.3)).toEqual(at({ shake: 0.7 }, 0.3))
    expect(at({ shake: 0.7 }, 0.3)).not.toEqual(at({ shake: 0.7 }, 0.4))
  })

  it('keeps every built-in framing finite for every move', () => {
    for (const { framing: start } of FRAMING_PRESETS) {
      for (const preset of CAMERA_PRESETS) {
        const state = cameraAt({ framing: start, move: preset.move, progress: 0.7, seconds: 3.5 })

        expect([...state.position, ...state.target, state.fovDeg].every(Number.isFinite)).toBe(true)
      }
    }
  })
})
