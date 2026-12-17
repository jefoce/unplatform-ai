import 'server-only'

export interface NumberLabel {
  x: number
  y: number
  text: string
  color: string
  size: number
}

interface ImageSize {
  width: number
  height: number
}

const DIGIT_SEGMENTS: Record<string, readonly string[]> = {
  '0': ['a', 'b', 'c', 'd', 'e', 'f'],
  '1': ['b', 'c'],
  '2': ['a', 'b', 'g', 'e', 'd'],
  '3': ['a', 'b', 'g', 'c', 'd'],
  '4': ['f', 'g', 'b', 'c'],
  '5': ['a', 'f', 'g', 'c', 'd'],
  '6': ['a', 'f', 'g', 'e', 'c', 'd'],
  '7': ['a', 'b', 'c'],
  '8': ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  '9': ['a', 'b', 'c', 'd', 'f', 'g'],
}

interface SegmentRectParams {
  segment: string
  left: number
  top: number
  width: number
  height: number
  thickness: number
  color: string
}

function segmentRect(params: SegmentRectParams): string {
  const { segment, left, top, width, height, thickness, color } = params
  const fill = `fill="${color}"`

  if (segment === 'a') {
    return `<rect x="${String(left)}" y="${String(top)}" width="${String(width)}" height="${String(thickness)}" ${fill}/>`
  }

  if (segment === 'd') {
    return `<rect x="${String(left)}" y="${String(top + height - thickness)}" width="${String(width)}" height="${String(thickness)}" ${fill}/>`
  }

  if (segment === 'g') {
    return `<rect x="${String(left)}" y="${String(top + Math.round((height - thickness) / 2))}" width="${String(width)}" height="${String(thickness)}" ${fill}/>`
  }

  if (segment === 'f') {
    return `<rect x="${String(left)}" y="${String(top)}" width="${String(thickness)}" height="${String(Math.round(height / 2))}" ${fill}/>`
  }

  if (segment === 'b') {
    return `<rect x="${String(left + width - thickness)}" y="${String(top)}" width="${String(thickness)}" height="${String(Math.round(height / 2))}" ${fill}/>`
  }

  if (segment === 'e') {
    return `<rect x="${String(left)}" y="${String(top + Math.round(height / 2))}" width="${String(thickness)}" height="${String(Math.round(height / 2))}" ${fill}/>`
  }

  return `<rect x="${String(left + width - thickness)}" y="${String(top + Math.round(height / 2))}" width="${String(thickness)}" height="${String(Math.round(height / 2))}" ${fill}/>`
}

function digitSvg(label: NumberLabel): string {
  const height = label.size
  const width = Math.round(height * 0.6)
  const thickness = Math.max(2, Math.round(height * 0.14))
  const left = Math.round(label.x - width / 2)
  const top = Math.round(label.y - height / 2)
  const segments = DIGIT_SEGMENTS[label.text] ?? []

  return segments
    .map((segment) => {
      return segmentRect({
        segment,
        left,
        top,
        width,
        height,
        thickness,
        color: label.color,
      })
    })
    .join('')
}

export function numberOverlay(labels: readonly NumberLabel[], size: ImageSize): Buffer {
  const shapes = labels
    .map((label) => {
      return digitSvg(label)
    })
    .join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(size.width)}" height="${String(size.height)}">${shapes}</svg>`

  return Buffer.from(svg)
}
