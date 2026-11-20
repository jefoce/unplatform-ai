import type { MaskPoint } from '@/core/tools/mask/mask-stroke'

export interface MaskSize {
  width: number
  height: number
}

export interface PaintParams {
  from: MaskPoint
  to: MaskPoint
  radius: number
  falloff: number
  isErase: boolean
}

interface PaintDotParams extends PaintParams, MaskSize {
  target: Uint8Array
  x: number
  y: number
}

function paintDot(params: PaintDotParams): void {
  const { target, width, height, x, y, radius, falloff, isErase } = params
  const minX = Math.max(0, Math.floor(x - radius))
  const maxX = Math.min(width - 1, Math.ceil(x + radius))
  const minY = Math.max(0, Math.floor(y - radius))
  const maxY = Math.min(height - 1, Math.ceil(y + radius))
  const solid = radius * (1 - falloff)

  for (let py = minY; py <= maxY; py += 1) {
    for (let px = minX; px <= maxX; px += 1) {
      const distance = Math.hypot(px - x, py - y)

      if (distance >= radius) {
        continue
      }

      const amount = distance <= solid ? 1 : (radius - distance) / (radius - solid)
      const index = py * width + px
      const current = target[index] ?? 0

      if (isErase) {
        target[index] = Math.round(current * (1 - amount))

        continue
      }

      target[index] = Math.round(current + (255 - current) * amount)
    }
  }
}

interface PaintIntoParams extends PaintParams, MaskSize {
  target: Uint8Array
}

export function paintInto(params: PaintIntoParams): void {
  const { from, to, radius } = params
  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy)
  const step = Math.max(0.5, radius * 0.25)
  const count = Math.max(1, Math.ceil(distance / step))

  for (let index = 0; index <= count; index += 1) {
    const ratio = index / count

    paintDot({
      ...params,
      x: from.x + dx * ratio,
      y: from.y + dy * ratio,
    })
  }
}
