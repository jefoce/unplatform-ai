import type { Vec3 } from './camera-moves'
import type { ItemPart, PartJoint, Shape } from './shapes'

type PartCore = [shape: Shape, at: Vec3, size: Vec3]

/** Shorthand for one part of an item. */
export function part([shape, at, size]: PartCore, extra: Partial<ItemPart> = {}): ItemPart {
  return { shape, at, size, ...extra }
}

interface WheelParams {
  x: number
  z: number
  radius: number
  width: number
}

/** Wheel that rolls without slipping. */
function wheel(params: WheelParams): ItemPart {
  const { x, z, radius, width } = params

  return {
    shape: 'cylinder',
    at: [x, radius, z],
    size: [radius * 2, width, radius * 2],
    turnDeg: [0, 0, 90],
    shade: 0.35,
    joint: {
      pivot: [x, radius, z],
      axis: 'x',
      kind: 'spin',
      drive: 'travel',
      cycle: Math.PI * 2 * radius,
    },
  }
}

interface WheelsParams {
  x: number

  /** Z of every axle. */
  axles: number[]
  radius: number
  width: number
}

/** Wheels on both sides for every axle. */
export function wheels(params: WheelsParams): ItemPart[] {
  const { x, radius, width, axles } = params

  return axles.flatMap((z) => {
    return [wheel({ x, z, radius, width }), wheel({ x: -x, z, radius, width })]
  })
}

interface LegParams {
  x: number
  z: number
  height: number
  width: number
  phase: number
}

function leg(params: LegParams): ItemPart {
  const { x, z, height, width, phase } = params

  const joint: PartJoint = {
    pivot: [x, height, z],
    axis: 'x',
    kind: 'swing',
    drive: 'travel',
    deg: 28,
    cycle: height * 1.9,
    phase,
  }

  return { shape: 'capsule', at: [x, height / 2, z], size: [width, height, width], joint }
}

interface BodySize {
  length: number
  height: number
  width: number
}

interface Neck {
  length: number
  width: number
  tiltDeg: number
}

interface QuadrupedParams {
  body: BodySize
  legHeight: number
  legWidth: number
  neck: Neck

  /** Width, height and length of the head. */
  head: Vec3
  tail: number
}

const DEG = Math.PI / 180

/** Four-legged animal. Diagonal legs move together, like a trot. */
export function quadruped(params: QuadrupedParams): ItemPart[] {
  const { body, legHeight, legWidth, neck, head, tail } = params
  const middle = legHeight + body.height * 0.4
  const x = body.width / 2 - legWidth / 2
  const z = body.length / 2 - legWidth * 0.7
  const lean = neck.tiltDeg * DEG
  const base: Vec3 = [0, middle + body.height * 0.2, body.length / 2 - neck.width * 0.4]

  const top: Vec3 = [
    0,
    base[1] + Math.cos(lean) * neck.length,
    base[2] + Math.sin(lean) * neck.length,
  ]

  const hip = legHeight + body.height * 0.15
  const legs = { height: hip, width: legWidth }

  return [
    part(['capsule', [0, middle, 0], [body.width, body.length, body.height]], {
      turnDeg: [90, 0, 0],
    }),
    part(
      [
        'capsule',
        [0, (base[1] + top[1]) / 2, (base[2] + top[2]) / 2],
        [neck.width, neck.length + neck.width, neck.width],
      ],
      { turnDeg: [neck.tiltDeg, 0, 0] },
    ),
    part(['sphere', [0, top[1], top[2] + head[2] * 0.3], head]),
    part(
      [
        'capsule',
        [0, middle - tail * 0.25, -body.length / 2 - tail * 0.2],
        [legWidth * 0.5, tail, legWidth * 0.5],
      ],
      { turnDeg: [35, 0, 0], shade: 0.8 },
    ),
    leg({ ...legs, x, z, phase: 0 }),
    leg({ ...legs, x: -x, z: -z, phase: 0 }),
    leg({ ...legs, x: -x, z, phase: 0.5 }),
    leg({ ...legs, x, z: -z, phase: 0.5 }),
  ]
}

/** Pair of parts mirrored left and right. */
export function pair([shape, at, size]: PartCore, extra: Partial<ItemPart> = {}): ItemPart[] {
  const [turnX, turnY, turnZ] = extra.turnDeg ?? [0, 0, 0]

  return [
    part([shape, at, size], extra),
    part([shape, [-at[0], at[1], at[2]], size], { ...extra, turnDeg: [turnX, -turnY, -turnZ] }),
  ]
}

/** Simple figure for crowds and background people. */
export function person(): ItemPart[] {
  const limb = { axis: 'x', kind: 'swing', drive: 'travel', cycle: 1.4 } as const

  return [
    part(['capsule', [0, 1.15, 0], [0.42, 0.72, 0.26]]),
    part(['sphere', [0, 1.65, 0], [0.22, 0.28, 0.24]], { shade: 1.15 }),
    part(['capsule', [0.1, 0.45, 0], [0.16, 0.9, 0.17]], {
      shade: 0.7,
      joint: { ...limb, pivot: [0.1, 0.88, 0], deg: 25 },
    }),
    part(['capsule', [-0.1, 0.45, 0], [0.16, 0.9, 0.17]], {
      shade: 0.7,
      joint: { ...limb, pivot: [-0.1, 0.88, 0], deg: 25, phase: 0.5 },
    }),
    part(['capsule', [0.27, 1.12, 0], [0.11, 0.7, 0.12]], {
      joint: { ...limb, pivot: [0.27, 1.42, 0], deg: 20, phase: 0.5 },
    }),
    part(['capsule', [-0.27, 1.12, 0], [0.11, 0.7, 0.12]], {
      joint: { ...limb, pivot: [-0.27, 1.42, 0], deg: 20 },
    }),
  ]
}
