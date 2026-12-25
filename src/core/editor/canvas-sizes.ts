import type { PixelSize } from '../media/geometry'

export const CANVAS_SHAPES = [
  '16:9',
  '9:16',
  '1:1',
  '4:5',
  '4:3',
  '3:4',
  '3:2',
  '2:3',
  '5:4',
  '21:9',
  '2:1',
  '9:21',
] as const

export type CanvasShape = (typeof CANVAS_SHAPES)[number]

export const CANVAS_SIZES = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
  '1:1': { width: 1080, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
  '4:3': { width: 1440, height: 1080 },
  '3:4': { width: 1080, height: 1440 },
  '3:2': { width: 1620, height: 1080 },
  '2:3': { width: 1080, height: 1620 },
  '5:4': { width: 1350, height: 1080 },
  '21:9': { width: 2520, height: 1080 },
  '2:1': { width: 2160, height: 1080 },
  '9:21': { width: 1080, height: 2520 },
} satisfies Record<CanvasShape, PixelSize>

/** What people make in each shape. */
export const CANVAS_USES = {
  '16:9': 'YouTube',
  '9:16': 'Reels, TikTok',
  '1:1': 'Square',
  '4:5': 'Feed post',
  '4:3': 'Classic TV',
  '3:4': 'Portrait',
  '3:2': 'Photo',
  '2:3': 'Pinterest',
  '5:4': 'Large photo',
  '21:9': 'Cinema',
  '2:1': 'Widescreen',
  '9:21': 'Tall phone',
} satisfies Record<CanvasShape, string>

/** Shapes a first clip may choose by itself. A tall phone recording still becomes 9:16. */
export const AUTO_SHAPES = [
  '16:9',
  '9:16',
  '1:1',
  '4:5',
  '4:3',
  '3:4',
  '21:9',
] as const satisfies readonly CanvasShape[]

export const CANVAS_EDGE_MIN = 128
export const CANVAS_EDGE_MAX = 4096

export function canvasShapeOf(size: PixelSize): CanvasShape | null {
  const found = CANVAS_SHAPES.find((shape) => {
    return CANVAS_SIZES[shape].width * size.height === CANVAS_SIZES[shape].height * size.width
  })

  return found ?? null
}

function safeEdge(value: number): number {
  const edge = Math.min(Math.max(value, CANVAS_EDGE_MIN), CANVAS_EDGE_MAX)

  return Math.round(edge / 2) * 2
}

/** Even sides inside the limits. H.264 stores color for pairs of pixels. */
export function safeCanvas(size: PixelSize): PixelSize {
  const scale = Math.min(1, CANVAS_EDGE_MAX / Math.max(size.width, size.height))

  return { width: safeEdge(size.width * scale), height: safeEdge(size.height * scale) }
}
