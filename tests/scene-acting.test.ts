import { describe, expect, it } from 'vitest'

import { EXPRESSION_PRESETS } from '../src/core/scene/expression-presets'
import { dragFace, dragHead, FACE_HANDLES, faceHandle } from '../src/core/scene/face-handles'
import { faceAt } from '../src/core/scene/face-motion'
import { FACE_SHAPES } from '../src/core/scene/face-shapes'
import { softPart } from '../src/core/scene/face-stretches'
import { perform, PERFORMANCES } from '../src/core/scene/performances'
import { STANDING } from '../src/core/scene/pose-builder'

const CLIP_SECONDS = 5
const FRAMES = CLIP_SECONDS * 24

const START = {
  poseKeys: [{ at: 0, pose: STANDING }],
  faceKeys: [{ at: 0, weights: {} }],
  faceLoop: 'none' as const,
  isBlinking: true,
}

function handleOf(id: string) {
  const handle = faceHandle(id)

  if (!handle) {
    throw new Error(`No handle ${id}`)
  }

  return handle
}

describe('ready faces', () => {
  it('never bend the head, that is for the user to do', () => {
    for (const { id, weights } of EXPRESSION_PRESETS) {
      expect(softPart(weights), id).toEqual({})
    }
  })
})

describe('ready acting', () => {
  it.each(PERFORMANCES)('$title uses known faces and never jumps', (performance) => {
    const body = perform({ body: START, performance, at: 0, clipSeconds: CLIP_SECONDS })

    const ids = EXPRESSION_PRESETS.map((preset) => {
      return preset.id
    })

    for (const beat of performance.beats) {
      expect(ids).toContain(beat.face)
    }

    expect(body.faceKeys).toHaveLength(performance.beats.length)

    const frames = Array.from({ length: FRAMES + 1 }, (_, frame) => {
      const at = frame / FRAMES

      return faceAt(body, { at, seconds: at * CLIP_SECONDS, clipSeconds: CLIP_SECONDS })
    })

    for (const [frame, face] of frames.slice(1).entries()) {
      for (const shape of FACE_SHAPES) {
        const before = frames[frame]?.[shape] ?? 0
        const now = face[shape] ?? 0

        expect(now).toBeGreaterThanOrEqual(0)
        expect(now).toBeLessThanOrEqual(1)

        // Blinks are the only thing that may be faster.
        if (!shape.startsWith('eyeBlink')) {
          expect(Math.abs(now - before), `${shape} at frame ${frame}`).toBeLessThan(0.3)
        }
      }
    }
  })

  it('keeps the loose skin the user has set', () => {
    const [performance] = PERFORMANCES

    if (!performance) {
      throw new Error('No acting')
    }

    const body = { ...START, softness: 0.8 }

    expect(perform({ body, performance, at: 0, clipSeconds: CLIP_SECONDS }).softness).toBe(0.8)
  })

  it('starts at the playhead and keeps earlier keys', () => {
    const [performance] = PERFORMANCES

    if (!performance) {
      throw new Error('No acting')
    }

    const body = perform({ body: START, performance, at: 0.5, clipSeconds: CLIP_SECONDS })

    expect(body.faceKeys[0]).toEqual(START.faceKeys[0])
    expect(body.faceKeys[1]?.at).toBe(0.5)
    expect(body.faceKeys.at(-1)?.at).toBeLessThanOrEqual(1)
  })
})

describe('dots on the face', () => {
  it('names a different point of the scan for every dot', () => {
    const vertices = new Set(
      FACE_HANDLES.map((handle) => {
        return handle.vertex
      }),
    )

    expect(vertices.size).toBe(FACE_HANDLES.length)
  })

  it('smiles with both corners, or with one', () => {
    const drag = { weights: {}, handle: handleOf('mouth-left'), side: 0, height: 0.01 }

    expect(dragFace({ ...drag, isMirrored: true })).toEqual({
      mouthSmileLeft: 0.5,
      mouthSmileRight: 0.5,
    })

    expect(dragFace({ ...drag, isMirrored: false })).toEqual({ mouthSmileLeft: 0.5 })
  })

  it('widens the mouth outwards on both halves', () => {
    const face = dragFace({
      weights: {},
      handle: handleOf('mouth-right'),
      side: -0.01,
      height: 0,
      isMirrored: true,
    })

    expect(face).toEqual({ mouthStretchLeft: 0.5, mouthStretchRight: 0.5 })
  })

  it('opens the jaw and turns the head', () => {
    const face = dragFace({
      weights: {},
      handle: handleOf('chin'),
      side: 0,
      height: -0.04,
      isMirrored: true,
    })

    const [bend, turn] = dragHead({ pose: STANDING, side: 0.02, height: 0.02 }).turns.head ?? []

    expect(face).toEqual({ jawOpen: 1 })
    expect(bend).toBeLessThan(0)
    expect(turn).toBeGreaterThan(0)
  })
})
