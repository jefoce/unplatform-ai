import type { Vec3 } from './camera-moves'

/** Basic shapes. Each fills a 1 m cube around its center before scaling. */
export const SHAPES = [
  'box',
  'sphere',
  'cylinder',
  'cone',
  'capsule',
  'pyramid',
  'wedge',
  'torus',
] as const

export type Shape = (typeof SHAPES)[number]

type JointAxis = 'x' | 'y' | 'z'

/** How a part moves by itself: legs swing and wheels roll with travel, wings beat with time. */
export interface PartJoint {
  pivot: Vec3
  axis: JointAxis
  kind: 'swing' | 'spin'
  drive: 'travel' | 'time'

  /** Swing: degrees to each side. Spin: unused. */
  deg?: number

  /** Travel: meters per cycle. Time: seconds per cycle. */
  cycle: number

  /** Offset 0..1, so opposite legs alternate. */
  phase?: number
}

/** One shape inside a library item. The item stands on y = 0 and faces +Z. */
export interface ItemPart {
  shape: Shape
  at: Vec3
  size: Vec3
  turnDeg?: Vec3

  /** Brightness against the object color, 1 when missing. */
  shade?: number
  joint?: PartJoint
}

export interface LibraryItem {
  id: string
  title: string
  parts: ItemPart[]
}

const FULL_TURN = 360

/** What moved so far: meters covered and seconds passed. */
export interface MovedSoFar {
  travel: number
  time: number
}

/** Angle of a joint in degrees for the distance covered and the time passed. */
export function jointAngle(joint: PartJoint, moved: MovedSoFar): number {
  const { kind, drive, deg = 0, cycle, phase = 0 } = joint
  const turns = moved[drive] / cycle + phase

  if (kind === 'spin') {
    return turns * FULL_TURN
  }

  // Legs of a standing animal hang straight.
  if (drive === 'travel' && moved.travel === 0) {
    return 0
  }

  return Math.sin(turns * Math.PI * 2) * deg
}
