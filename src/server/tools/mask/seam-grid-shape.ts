import 'server-only'

import { bandWidthAt, type BandWidthField } from './band-width'
import type { SupportBox } from './border-distance'
import { MASK_SEAM } from './seam-config'

export const SOURCE_KIND = 0
export const MODEL_KIND = 1
export const VARIABLE_KIND = 2

export interface GridShape {
  kinds: Uint8Array
  nodeOfCell: Int32Array
  nodeCount: number
  hasModelAnchor: boolean
  scale: number
  columns: number
  rows: number
}

interface BandCountParams {
  alpha: Uint8Array
  width: number
  box: SupportBox
  distances: Float64Array
  bandPx: number
  bandField?: BandWidthField | null
}

interface ScaleParams {
  bandPixels: number
  bandPx: number
}

interface ShapeParams {
  alpha: Uint8Array
  width: number
  box: SupportBox
  distances: Float64Array
  bandPx: number
  bandField?: BandWidthField | null
}

interface SampleKindParams {
  alpha: Uint8Array
  width: number
  box: SupportBox
  distances: Float64Array
  bandPx: number
  bandField?: BandWidthField | null
  column: number
  row: number
  scale: number
}

interface ClassifyParams extends ShapeParams {
  scale: number
  columns: number
  rows: number
}

function countBandPixels(params: BandCountParams): number {
  const { alpha, width, box, distances, bandPx, bandField } = params
  let count = 0

  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const alphaIndex = (box.top + y) * width + box.left + x

      if ((alpha[alphaIndex] ?? 0) === 0) {
        continue
      }

      const distance = distances[y * box.width + x] ?? 0

      const localBandPx = bandWidthAt({
        field: bandField,
        x: box.left + x,
        y: box.top + y,
        fallbackPx: bandPx,
      })

      if (distance < localBandPx) {
        count += 1
      }
    }
  }

  return count
}

function chooseScale(params: ScaleParams): number {
  const { bandPixels, bandPx } = params
  const maxScale = Math.max(1, Math.floor((bandPx - 2) / MASK_SEAM.minBandSamples))
  let scale = 1

  while (scale < maxScale && bandPixels / (scale * scale) > MASK_SEAM.maxNodes) {
    scale += 1
  }

  return scale
}

function sampleKind(params: SampleKindParams): number {
  const { alpha, width, box, distances, bandPx, bandField, column, row, scale } = params
  const sampleX = box.left + column * scale
  const sampleY = box.top + row * scale

  const isInside =
    sampleX >= box.left &&
    sampleY >= box.top &&
    sampleX < box.left + box.width &&
    sampleY < box.top + box.height

  if (!isInside) {
    return SOURCE_KIND
  }

  const alphaIndex = sampleY * width + sampleX

  if ((alpha[alphaIndex] ?? 0) === 0) {
    return SOURCE_KIND
  }

  const distance = distances[(sampleY - box.top) * box.width + (sampleX - box.left)] ?? 0

  if (!(distance > MASK_SEAM.boundaryDistancePx)) {
    return SOURCE_KIND
  }

  const localBandPx = bandWidthAt({
    field: bandField,
    x: sampleX,
    y: sampleY,
    fallbackPx: bandPx,
  })

  if (distance >= localBandPx) {
    return MODEL_KIND
  }

  return VARIABLE_KIND
}

function classifyGrid(params: ClassifyParams): GridShape {
  const { alpha, width, box, distances, bandPx, bandField, scale, columns, rows } = params
  const cellCount = columns * rows
  const kinds = new Uint8Array(cellCount)
  const nodeOfCell = new Int32Array(cellCount).fill(-1)
  let nodeCount = 0
  let hasModelAnchor = false

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const cell = row * columns + column

      const kind = sampleKind({
        alpha,
        width,
        box,
        distances,
        bandPx,
        bandField,
        column,
        row,
        scale,
      })

      kinds[cell] = kind

      if (kind === MODEL_KIND) {
        hasModelAnchor = true
      }

      if (kind === VARIABLE_KIND) {
        nodeOfCell[cell] = nodeCount
        nodeCount += 1
      }
    }
  }

  return { kinds, nodeOfCell, nodeCount, hasModelAnchor, scale, columns, rows }
}

/**
 * Samples the support band on a regular grid and tags each cell as source,
 * model or variable seam node.
 */
export function buildGridShape(params: ShapeParams): GridShape {
  const { alpha, width, box, distances, bandPx, bandField } = params
  const extraBandPx = bandField?.maxPx ?? 0
  const effectiveBandPx = Math.max(bandPx, extraBandPx)

  const bandPixels = countBandPixels({
    alpha,
    width,
    box,
    distances,
    bandPx,
    bandField,
  })

  const scale = chooseScale({ bandPixels, bandPx: effectiveBandPx })
  const columns = Math.floor((box.width - 1) / scale) + 2
  const rows = Math.floor((box.height - 1) / scale) + 2

  return classifyGrid({
    alpha,
    width,
    box,
    distances,
    bandPx,
    bandField,
    scale,
    columns,
    rows,
  })
}
