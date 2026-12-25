import { afterEach, describe, expect, it } from 'vitest'

import { newMask } from '@/core/editor/clip-mask'
import { shownBounds, snapMove, snapScale, stageLines } from '@/core/editor/stage-snap'
import { useEditorStore } from '@/features/editor/editor-store'
import { snapMaskMove, snapMaskSize } from '@/features/editor/snap-mask'
import { stageReach } from '@/features/editor/stage-reach'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const SCREEN = { width: 800, height: 450 }
const small = clip({ id: 'small', box: { x: 0.1, y: 0.2, width: 0.3, height: 0.3 } })

const other = clip({
  id: 'other',
  trackId: 'V2',
  box: { x: 0.55, y: 0.6, width: 0.2, height: 0.2 },
})

const scene = project([small, other])
const reach = { x: 8 / SCREEN.width, y: 8 / SCREEN.height }
const lines = stageLines(scene, { clip: small, frame: 5 })
const bounds = shownBounds(scene, { clip: small, frame: 5 })

afterEach(() => {
  useEditorStore.setState({ isSnapping: true })
})

describe('moving on the player', () => {
  it('sticks to the canvas with its edges and its middle', () => {
    expect(stageReach(SCREEN)).toEqual(reach)

    const left = snapMove({ bounds: { ...bounds, x: 0.006 }, lines, reach })
    const middle = snapMove({ bounds: { ...bounds, x: 0.357 }, lines, reach })

    expect(left.dx).toBeCloseTo(-0.006)
    expect(left.guides.x).toEqual([0])
    expect(middle.dx).toBeCloseTo(-0.007)
    expect(middle.guides.x).toContain(0.5)
  })

  it('sticks to other clips that are seen, on both axes at once', () => {
    const { dx, dy, guides } = snapMove({ bounds: { ...bounds, x: 0.245, y: 0.61 }, lines, reach })

    expect(dx).toBeCloseTo(0.005)
    expect(dy).toBeCloseTo(-0.01)
    expect(guides.x[0]).toBeCloseTo(0.55)
    expect(guides.y[0]).toBeCloseTo(0.6)
  })

  it('leaves out clips of another moment', () => {
    const later = project([small, { ...other, startFrame: 100 }])

    expect(stageLines(later, { clip: small, frame: 5 })).toEqual({ x: [0, 0.5, 1], y: [0, 0.5, 1] })
  })

  it('does nothing while the magnet is off', () => {
    useEditorStore.setState({ isSnapping: false })

    const mask = { ...newMask('rectangle', SCREEN), x: 0.505 }

    expect(stageReach(SCREEN)).toBeNull()

    expect(snapMaskMove(mask, { size: SCREEN, scale: 1 })).toEqual({
      mask,
      guides: { x: [], y: [] },
    })
  })
})

describe('sizing on the player', () => {
  it('stops where an edge meets a line', () => {
    const { scale, guides } = snapScale({ bounds, lines, reach }, 1.64)

    // From the middle at 0.25 the left edge reaches 0 and the right one the middle of the canvas.
    expect(scale).toBeCloseTo(0.25 / 0.15)
    expect(guides.x).toEqual([0, 0.5])
  })
})

describe('a mask', () => {
  const picture = { size: SCREEN, scale: 1 }

  it('sticks to the middle and the edges of its picture', () => {
    const mask = { ...newMask('rectangle', SCREEN), x: 0.505, y: 0.306 }
    const { mask: moved, guides } = snapMaskMove(mask, picture)

    expect(moved.x).toBeCloseTo(0.5)
    expect(moved.y).toBeCloseTo(0.3)
    expect(guides).toEqual({ x: [0.5], y: [0] })
    expect(snapMaskSize({ ...mask, x: 0.5, width: 0.99 }, picture).mask.width).toBe(1)
  })
})
