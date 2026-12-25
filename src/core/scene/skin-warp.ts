import { clamp } from 'lodash-es'

import type { Vec3 } from './camera-moves'
import {
  EYE,
  EYE_RADIUS,
  type SkinField,
  type SkinLump,
  type SkinPull,
  type SkinTouch,
} from './skin-field'
import { addVec, dotVec, lengthVec, scaleVec, subVec, unitVec } from './vector'

/**
 * Moves one point of the head. The graphics card does the same for every vertex
 * (`skin-glsl.ts`), this copy is for handles and tests. Change both together.
 */
export interface WarpInput {
  field: SkinField

  /** Teeth and eyes are hard: hands and pulls slide the skin over them. */
  isSkin: boolean
}

function smooth(low: number, high: number): (value: number) => number {
  return (value) => {
    const t = clamp((value - low) / (high - low), 0, 1)

    return t * t * (3 - 2 * t)
  }
}

/** Where a palm or a fingertip pushes the skin: inward, wide and soft at the rim. */
function pressed(point: Vec3, touch: SkinTouch): Vec3 {
  const inward = unitVec(subVec([0, 1.53, 0.045], touch.center))
  const way = subVec(touch.center, point)
  const deep = dotVec(way, inward)
  const aside = lengthVec(subVec(way, scaleVec(inward, deep)))
  const depth = deep + touch.radius - (aside * aside) / (touch.radius * 4)
  const soft = (depth + Math.sqrt(depth * depth + 0.00002)) / 2

  // Only the near side of the head feels it, and the skull does not give way at all.
  const near = smooth(-0.09, -0.05)(deep)
  const flesh = 1 - 0.97 * smooth(1.55, 1.6)(point[1])

  return scaleVec(inward, Math.min(soft, 0.024) * near * flesh)
}

/**
 * Skin near a held point goes along. In front of the hand it is pushed together
 * far ahead, behind it only a short piece stretches, so the rest of the face stays.
 */
function pulled(point: Vec3, pull: SkinPull): Vec3 {
  const way = subVec(point, pull.from)
  const length = lengthVec(pull.by)
  const ahead = dotVec(unitVec(way), unitVec(pull.by))
  const far = Math.max(pull.base, length * 1.65)
  const reach = pull.base + (far - pull.base) * smooth(0.3, 1)(ahead)
  const share = 1 - smooth(0.005, reach)(lengthVec(way))

  // Skin is grown to the bone around the eyes, so a pulled lip never covers them.
  const isBelow = pull.from[1] < 1.54
  const free = 1 - Number(isBelow) * smooth(1.525, 1.553)(point[1])

  return scaleVec(pull.by, share * free)
}

/** Skin only. */
function touched(point: Vec3, field: SkinField): Vec3 {
  let total = 0
  let sum: Vec3 = [0, 0, 0]

  for (const touch of field.touches) {
    const push = pressed(point, touch)
    const amount = lengthVec(push)

    total += amount
    sum = addVec(sum, scaleVec(push, amount))
  }

  // The deepest finger wins, so four fingers do not push four times.
  let moved = addVec(point, scaleVec(sum, 1 / Math.max(0.0001, total)))

  for (const pull of field.pulls) {
    moved = addVec(moved, pulled(point, pull))
  }

  return moved
}

/** Rises to 1 at the rim of a lump and fades outside, without a crease. */
function swelling(share: number, grow: number): number {
  if (share < 1) {
    return share * (1.5 - 0.5 * share * share)
  }

  const width = Math.max(0.8, grow * 0.68)

  return Math.exp(-((share - 1) ** 2) / (2 * width * width))
}

function grown(point: Vec3, field: SkinField): Vec3 {
  let moved = point

  for (const { center, radius, grow, move } of field.lumps) {
    const way = subVec(point, center)
    const distance = Math.max(0.00001, lengthVec(way))
    const share = distance / radius
    const push = grow * radius * swelling(share, grow)
    const carry = swelling(Math.max(1, share), grow)

    moved = addVec(moved, addVec(scaleVec(way, push / distance), scaleVec(move, carry)))
  }

  return moved
}

/** Radius of the eye itself. */
const EYEBALL = 0.0144

interface Lid {
  weight: number
  lump: SkinLump | undefined
}

/** Lids slide off a popped eye and lie around it as a ring. */
function openedLid(point: Vec3, lid: Lid): Vec3 {
  const { weight, lump } = lid

  if (!lump || weight < 0.01) {
    return point
  }

  const [cx, cy, cz] = addVec(lump.center, lump.move)
  const ball = EYEBALL * (1 + lump.grow * 1.13) + 0.0006
  const [dx, dy] = [point[0] - cx, point[1] - cy]
  const away = Math.max(0.00001, Math.hypot(dx, dy))
  const open = clamp(weight * 1.6, 0, 1) * smooth(-0.6, 0.1)((point[2] - cz) / ball)
  const rim = ball * 0.78
  const ring = Math.min(away, rim * 1.9)
  const next = away + (rim + (ring * 0.9) / 1.9 - ring) * open * (1 - smooth(1.5, 1.9)(away / rim))
  const hug = cz + Math.sqrt(Math.max(0, ball * ball * 1.03 - next * next))
  const lift = open * (1 - smooth(0.9, 1.25)(next / ball)) * Math.max(0, hug - point[2])

  return [cx + (dx / away) * next, cy + (dy / away) * next, point[2] + lift]
}

/** Nothing else that is hard lies this close to the middle of an eye. */
const EYE_REACH = 0.0172

/** An eyeball rolls in its socket: up or down, then to the side. */
function rolled(point: Vec3, field: SkinField): Vec3 {
  const isLeft = point[0] > 0
  const [side, height] = isLeft ? field.eyes.left : field.eyes.right
  const center: Vec3 = [Math.sign(point[0]) * EYE[0], EYE[1], EYE[2]]
  const [x, y, z] = subVec(point, center)

  if ((side === 0 && height === 0) || Math.hypot(x, y, z) > EYE_REACH) {
    return point
  }

  const up = y * Math.cos(height) + z * Math.sin(height)
  const front = z * Math.cos(height) - y * Math.sin(height)

  return addVec(center, [
    x * Math.cos(side) + front * Math.sin(side),
    up,
    front * Math.cos(side) - x * Math.sin(side),
  ])
}

const EAR_FOOT: Vec3 = [0.071, 1.552, 0.03]

/** Pointed ears, growing out of the ear only. */
function eared(point: Vec3, field: SkinField): Vec3 {
  const [x, y, z] = point
  const isLeft = x > 0
  const weight = isLeft ? field.ears.left : field.ears.right

  const inside =
    smooth(1.505, 1.52)(y) * (1 - smooth(1.574, 1.592)(y)) * (1 - smooth(0.05, 0.065)(z))

  const share = smooth(0.0705, 0.0805)(Math.abs(x)) * inside * weight
  const side = isLeft ? 1 : -1
  const up = y - EAR_FOOT[1]

  return [
    x + side * share * (0.03 + Math.max(0, up) * 0.9 + (Math.abs(x) - EAR_FOOT[0]) * 1.4),
    y + share * (up * 1.5 + 0.012),
    z + share * ((z - EAR_FOOT[2]) * 0.8 - 0.014),
  ]
}

/** The lump of one eye, if it pops out. */
function eyeLump(field: SkinField, side: number): SkinLump | undefined {
  return field.lumps.find(({ center, radius }) => {
    return radius === EYE_RADIUS && center[0] * side > 0
  })
}

const FOOT = 1.468
const HEIGHT = 0.19
const DEPTH = 0.05

/** The whole head: size, cone, wide skull, swirl. The neck stays. */
function shaped(point: Vec3, field: SkinField): Vec3 {
  const [px, py, pz] = point
  const { wide, tall, cone, alien, swirl } = field
  const mask = smooth(1.452, 1.522)(py + 0.45 * pz)
  const up = (py - FOOT) / HEIGHT

  let across = wide

  across *= 1 + cone * (0.42 - 1.18 * smooth(0.12, 1.05)(up))
  across *= 1 + alien * (0.42 * smooth(0.35, 0.85)(up) - 0.3 * (1 - smooth(0, 0.5)(up)))
  across = Math.max(0.12, across)

  let x = px * (1 + (across - 1) * mask)
  let z = DEPTH + (pz - DEPTH) * (1 + (across - 1) * mask * 0.75)
  let y = py + Math.max(0, py - FOOT) * (tall - 1 + cone * 0.32 * clamp(up, 0, 1)) * mask

  const middle = FOOT + 0.085 * tall
  const radius = Math.hypot(x / wide, (y - middle) / tall)
  const angle = swirl * (1 - smooth(0, 0.135)(radius)) * mask
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const [dx, dy] = [x, y - middle]

  x = dx * cos - dy * sin
  y = middle + dx * sin + dy * cos
  z += Math.abs(Math.sin(angle)) * 0.004

  return [x, y, z]
}

/** How loose the flesh is here: cheeks, lips, jowls and ears, not the skull. */
function looseness(point: Vec3): number {
  const [x, y, z] = point
  const low = 1 - smooth(1.495, 1.56)(y)
  const front = smooth(0.03, 0.09)(z)
  const ear = smooth(0.068, 0.082)(Math.abs(x))
  const neck = smooth(1.42, 1.462)(y + 0.12 * z)

  return Math.max(low * front * neck, ear * 0.7, 0.04)
}

/** Flesh that is late when the head turns or the jaw drops. */
function late(point: Vec3, input: LateInput): Vec3 {
  const { rest, isSkin, field } = input
  const { lag, rubber } = field
  const up = Math.max(0, (point[1] - FOOT) / HEIGHT)
  const hard = rubber * up * up * 0.9
  const flesh = isSkin ? looseness(rest) * lag.softness * 3.2 : 0
  const amount = hard + flesh
  const [a, b, c] = scaleVec(lag.turn, amount)
  const [x, y, z] = subVec(point, [0, 1.49, 0.02])

  return addVec(point, [b * z - c * y, c * x - a * z - lag.drop * flesh, a * y - b * x])
}

interface LateInput extends WarpInput {
  rest: Vec3
}

export function warpPoint(point: Vec3, input: WarpInput): Vec3 {
  const { field, isSkin } = input
  let moved = point

  if (isSkin) {
    moved = eared(touched(point, field), field)
  } else {
    moved = rolled(point, field)
  }

  moved = grown(moved, field)

  if (isSkin) {
    moved = openedLid(moved, { weight: field.lids.left, lump: eyeLump(field, 1) })
    moved = openedLid(moved, { weight: field.lids.right, lump: eyeLump(field, -1) })
  }

  return late(shaped(moved, field), { ...input, rest: point })
}
