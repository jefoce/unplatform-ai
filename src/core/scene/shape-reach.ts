import type { Vec3 } from './camera-moves'
import type { ItemPart, Shape } from './shapes'
import { addVec, dotVec, scaleVec } from './vector'

const DEG = Math.PI / 180

/** The own axes of something turned by `turnDeg`, in the order of angles that objects are drawn with. */
function axesOf(turnDeg: Vec3): [Vec3, Vec3, Vec3] {
  const [a, b, c] = scaleVec(turnDeg, DEG)
  const [sinA, cosA] = [Math.sin(a), Math.cos(a)]
  const [sinB, cosB] = [Math.sin(b), Math.cos(b)]
  const [sinC, cosC] = [Math.sin(c), Math.cos(c)]

  const right: Vec3 = [
    cosB * cosC,
    cosA * sinC + sinA * sinB * cosC,
    sinA * sinC - cosA * sinB * cosC,
  ]

  const up: Vec3 = [
    -cosB * sinC,
    cosA * cosC - sinA * sinB * sinC,
    sinA * cosC + cosA * sinB * sinC,
  ]

  const front: Vec3 = [sinB, -sinA * cosB, cosA * cosB]

  return [right, up, front]
}

/** A direction in the scene, seen from inside something turned by `turnDeg`. */
export function seenFrom(turnDeg: Vec3, direction: Vec3): Vec3 {
  const [right, up, front] = axesOf(turnDeg)

  return [dotVec(right, direction), dotVec(up, direction), dotVec(front, direction)]
}

/** The other way: a direction inside something turned by `turnDeg`, as the scene sees it. */
export function turnedOut(turnDeg: Vec3, direction: Vec3): Vec3 {
  const [right, up, front] = axesOf(turnDeg)
  const [x, y, z] = direction

  return addVec(addVec(scaleVec(right, x), scaleVec(up, y)), scaleVec(front, z))
}

type Reach = (way: Vec3) => number

/** How far each shape of 1 m reaches along a direction that is already scaled. */
const REACH: Record<Exclude<Shape, 'capsule'>, Reach> = {
  box: ([x, y, z]) => {
    return (Math.abs(x) + Math.abs(y) + Math.abs(z)) / 2
  },
  sphere: ([x, y, z]) => {
    return Math.hypot(x, y, z) / 2
  },
  cylinder: ([x, y, z]) => {
    return (Math.hypot(x, z) + Math.abs(y)) / 2
  },
  cone: ([x, y, z]) => {
    return Math.max(y, Math.hypot(x, z) - y) / 2
  },
  pyramid: ([x, y, z]) => {
    return Math.max(y, Math.abs(x) + Math.abs(z) - y) / 2
  },
  wedge: ([x, y, z]) => {
    return (Math.abs(x) + Math.max(Math.abs(z) - y, y - z)) / 2
  },
  torus: ([x, y, z]) => {
    return Math.hypot(x, y) * 0.375 + Math.hypot(x, y, z) * 0.125
  },
}

function capsuleReach(size: Vec3, way: Vec3): number {
  const [width, height, depth] = size
  const straight = Math.max(0, height - width)

  return (
    (Math.hypot(way[0] * width, way[1] * width, way[2] * depth) + Math.abs(way[1]) * straight) / 2
  )
}

/** How far a part of an item reaches along a direction, from the origin of the item. */
export function partReach(part: ItemPart, way: Vec3): number {
  const { shape, at, size, turnDeg = [0, 0, 0] } = part
  const own = seenFrom(turnDeg, way)

  if (shape === 'capsule') {
    return dotVec(at, way) + capsuleReach(size, own)
  }

  return dotVec(at, way) + REACH[shape]([own[0] * size[0], own[1] * size[1], own[2] * size[2]])
}
