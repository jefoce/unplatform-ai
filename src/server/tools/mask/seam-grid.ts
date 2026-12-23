import 'server-only'

import type { BandWidthField } from './band-width'
import type { SupportBox } from './border-distance'
import type { RgbaPixels } from './pixels'
import { MASK_SEAM } from './seam-config'
import { buildSeamEdges } from './seam-edges'
import { solveMinCut } from './seam-flow'
import {
  buildGridShape,
  type GridShape,
  MODEL_KIND,
  SOURCE_KIND,
  VARIABLE_KIND,
} from './seam-grid-shape'
import { dilateMismatch, expandStructure, mismatchCosts } from './seam-mismatch'

interface SeamGridParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  width: number
  height: number
  box: SupportBox
  distances: Float64Array
  bandPx: number
  bandField?: BandWidthField | null
}

export interface SeamGrid {
  box: SupportBox
  scale: number
  columns: number
  rows: number
  labels: Uint8Array
  structure: Uint8Array
}

interface FillMismatchParams {
  source: RgbaPixels
  model: RgbaPixels
  width: number
  height: number
  box: SupportBox
  shape: GridShape
  mismatch: Float32Array
  structureRaw: Uint8Array
}

interface LabelParams {
  shape: GridShape
  reachable: Uint8Array
  cell: number
}

interface BuildParams extends SeamGridParams {
  shape: GridShape
}

function fillMismatch(params: FillMismatchParams): void {
  const { source, model, width, height, box, shape, mismatch, structureRaw } = params
  const { kinds, scale, columns, rows } = shape

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const cell = row * columns + column

      if (kinds[cell] !== VARIABLE_KIND) {
        continue
      }

      const costs = mismatchCosts({
        source,
        model,
        width,
        height,
        x: box.left + column * scale,
        y: box.top + row * scale,
      })

      mismatch[cell] = costs.total

      if (costs.gradient > MASK_SEAM.structureThreshold) {
        structureRaw[cell] = 1
      }
    }
  }
}

function labelOfCell(params: LabelParams): number {
  const { shape, reachable, cell } = params
  const kind = shape.kinds[cell] ?? SOURCE_KIND

  if (kind === SOURCE_KIND) {
    return 0
  }

  if (kind === MODEL_KIND) {
    return 1
  }

  const node = shape.nodeOfCell[cell] ?? -1

  if (node < 0) {
    return 0
  }

  if (reachable[node] === 0) {
    return 1
  }

  return 0
}

function solveGrid(params: BuildParams): SeamGrid | null {
  const { source, model, width, height, box, distances, bandPx, bandField, shape } = params
  const { kinds, nodeOfCell, nodeCount, hasModelAnchor, scale, columns, rows } = shape

  if (nodeCount === 0 || !hasModelAnchor) {
    return null
  }

  const mismatch = new Float32Array(columns * rows)
  const structureRaw = new Uint8Array(columns * rows)

  fillMismatch({
    source,
    model,
    width,
    height,
    box,
    shape,
    mismatch,
    structureRaw,
  })

  const extraBandPx = bandField?.maxPx ?? 0
  const effectiveBandPx = Math.max(bandPx, extraBandPx)
  const seamFeatherPx = Math.max(1, Math.round(effectiveBandPx * MASK_SEAM.seamFeatherShare))
  const dilationRadius = Math.max(1, Math.ceil(seamFeatherPx / scale))
  const edgeMismatch = dilateMismatch({ mismatch, columns, rows, radius: dilationRadius })
  const wideRadius = Math.max(1, Math.round((effectiveBandPx * MASK_SEAM.featherShare) / scale))

  const structure = expandStructure({
    raw: structureRaw,
    columns,
    rows,
    radius: wideRadius,
  })

  const edges = buildSeamEdges({
    box,
    distances,
    bandPx,
    bandField,
    scale,
    columns,
    rows,
    kinds,
    nodeOfCell,
    mismatch,
    edgeMismatch,
    nodeCount,
  })

  const reachable = solveMinCut({
    nodeCount: nodeCount + 2,
    source: nodeCount,
    sink: nodeCount + 1,
    edges,
  })

  const labels = new Uint8Array(columns * rows)

  for (let cell = 0; cell < labels.length; cell += 1) {
    labels[cell] = labelOfCell({ shape, reachable, cell })
  }

  return { box, scale, columns, rows, labels, structure }
}

/**
 * Builds the band cost grid and solves the minimum cut between the outer
 * source edge and the inner model edge. Returns null when no seam graph fits.
 */
export function solveSeamGrid(params: SeamGridParams): SeamGrid | null {
  const { alpha, width, box, distances, bandPx, bandField } = params
  const shape = buildGridShape({ alpha, width, box, distances, bandPx, bandField })

  return solveGrid({ ...params, shape })
}
