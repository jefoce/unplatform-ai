import type { Vec3 } from './camera-moves'

export function addVec(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

export function subVec(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

export function scaleVec(a: Vec3, factor: number): Vec3 {
  return [a[0] * factor, a[1] * factor, a[2] * factor]
}

export function dotVec(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

export function crossVec(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

export function lengthVec(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2])
}

/** Unit vector, or straight down when the input has no length. */
export function unitVec(a: Vec3): Vec3 {
  const length = lengthVec(a)

  if (length < 1e-6) {
    return [0, -1, 0]
  }

  return scaleVec(a, 1 / length)
}

/** Subtracts from 0, because negating 0 gives -0 and saved files do not keep that. */
export function mirrorVec(a: Vec3): Vec3 {
  return [0 - a[0], a[1], a[2]]
}

/** Turns one direction into another along the shortest arc. */
export function slerpVec(from: Vec3, to: Vec3): (share: number) => Vec3 {
  const start = unitVec(from)
  const end = unitVec(to)
  const angle = Math.acos(Math.min(1, Math.max(-1, dotVec(start, end))))

  return (share) => {
    if (angle < 1e-4 || Math.sin(angle) < 1e-4) {
      const nearest = share < 0.5 ? start : end

      return nearest
    }

    const a = Math.sin((1 - share) * angle) / Math.sin(angle)
    const b = Math.sin(share * angle) / Math.sin(angle)

    return addVec(scaleVec(start, a), scaleVec(end, b))
  }
}
