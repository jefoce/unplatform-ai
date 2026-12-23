import 'server-only'

import { bandWidthAt, type BandWidthField } from './band-width'
import type { SupportBox } from './border-distance'
import { MASK_SEAM } from './seam-config'

const SOURCE_KIND = 0
const MODEL_KIND = 1
const VARIABLE_KIND = 2

const NEIGHBOUR_STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

interface SeamEdgeLists {
  from: number[]
  to: number[]
  capacity: number[]
}

interface SeamEdgeParams {
  box: SupportBox
  distances: Float64Array
  bandPx: number
  bandField?: BandWidthField | null
  scale: number
  columns: number
  rows: number
  kinds: Uint8Array
  nodeOfCell: Int32Array
  mismatch: Float32Array
  edgeMismatch: Float32Array
  nodeCount: number
}

interface EdgeState extends SeamEdgeParams {
  lists: SeamEdgeLists
  sourceNode: number
  sinkNode: number
}

interface AddEdgeParams {
  lists: SeamEdgeLists
  from: number
  to: number
  capacity: number
}

interface PriorParams {
  distance: number
  nominal: number
  area: number
  mismatch: number
}

interface PriorCosts {
  sourceCost: number
  modelCost: number
}

interface NodeParams {
  state: EdgeState
  cell: number
  column: number
  row: number
}

interface PairParams {
  first: number
  second: number
  scale: number
}

interface StepParams {
  state: EdgeState
  node: number
  column: number
  row: number
  edgeValue: number
  step: readonly [number, number]
}

interface NeighbourKindParams {
  state: EdgeState
  nextColumn: number
  nextRow: number
}

function addEdge(params: AddEdgeParams): void {
  const { lists, from, to, capacity } = params

  if (capacity <= 0) {
    return
  }

  lists.from.push(from)
  lists.to.push(to)
  lists.capacity.push(capacity)
}

function anchorCost(mismatch: number, scale: number): number {
  return (MASK_SEAM.smoothWeight + MASK_SEAM.edgeMismatchWeight * mismatch) * scale
}

function pairCost(params: PairParams): number {
  const { first, second, scale } = params
  const average = (first + second) * 0.5

  return (MASK_SEAM.smoothWeight + MASK_SEAM.edgeMismatchWeight * average) * scale
}

function priorCosts(params: PriorParams): PriorCosts {
  const { distance, nominal, area, mismatch } = params
  const delta = distance - nominal
  const modelMismatch = MASK_SEAM.mismatchWeight * mismatch * area

  if (delta > 0) {
    const sourceCost = MASK_SEAM.nominalWeight * delta * area

    return { sourceCost, modelCost: modelMismatch }
  }

  if (delta < 0) {
    const sourceCost = MASK_SEAM.nominalWeight * -delta * area

    return { sourceCost: 0, modelCost: sourceCost + modelMismatch }
  }

  return { sourceCost: 0, modelCost: modelMismatch }
}

function neighbourKind(params: NeighbourKindParams): number {
  const { state, nextColumn, nextRow } = params

  const isInside =
    nextColumn >= 0 && nextRow >= 0 && nextColumn < state.columns && nextRow < state.rows

  if (!isInside) {
    return SOURCE_KIND
  }

  return state.kinds[nextRow * state.columns + nextColumn] ?? SOURCE_KIND
}

function addStepEdge(params: StepParams): void {
  const { state, node, column, row, edgeValue, step } = params
  const { lists, sourceNode, sinkNode, scale, columns } = state
  const nextColumn = column + step[0]
  const nextRow = row + step[1]
  const nextKind = neighbourKind({ state, nextColumn, nextRow })

  if (nextKind === MODEL_KIND) {
    addEdge({ lists, from: node, to: sinkNode, capacity: anchorCost(edgeValue, scale) })

    return
  }

  if (nextKind !== VARIABLE_KIND) {
    addEdge({ lists, from: sourceNode, to: node, capacity: anchorCost(edgeValue, scale) })

    return
  }

  const nextCell = nextRow * columns + nextColumn
  const nextNode = state.nodeOfCell[nextCell] ?? -1

  if (nextNode <= node) {
    return
  }

  const capacity = pairCost({
    first: edgeValue,
    second: state.edgeMismatch[nextCell] ?? 0,
    scale,
  })

  addEdge({ lists, from: node, to: nextNode, capacity })
  addEdge({ lists, from: nextNode, to: node, capacity })
}

function addNodeEdges(params: NodeParams): void {
  const { state, cell, column, row } = params
  const node = state.nodeOfCell[cell] ?? -1

  if (node < 0) {
    return
  }

  const { box, distances, bandPx, bandField, scale, mismatch, edgeMismatch } = state
  const sampleX = box.left + column * scale
  const sampleY = box.top + row * scale
  const distance = distances[(sampleY - box.top) * box.width + (sampleX - box.left)] ?? 0

  const localBandPx = bandWidthAt({
    field: bandField,
    x: sampleX,
    y: sampleY,
    fallbackPx: bandPx,
  })

  const costs = priorCosts({
    distance,
    nominal: (localBandPx + 1) / 2,
    area: scale * scale,
    mismatch: mismatch[cell] ?? 0,
  })

  addEdge({ lists: state.lists, from: state.sourceNode, to: node, capacity: costs.modelCost })
  addEdge({ lists: state.lists, from: node, to: state.sinkNode, capacity: costs.sourceCost })

  for (const step of NEIGHBOUR_STEPS) {
    addStepEdge({ state, node, column, row, edgeValue: edgeMismatch[cell] ?? 0, step })
  }
}

/**
 * Builds the min-cut edge capacities for the band grid. Unary terms center
 * the seam on its nominal offset and bias mismatched pixels to the source
 * side. Pairwise terms price the cut by colour and gradient mismatch.
 */
export function buildSeamEdges(params: SeamEdgeParams): SeamEdgeLists {
  const lists: SeamEdgeLists = { from: [], to: [], capacity: [] }

  const state: EdgeState = {
    ...params,
    lists,
    sourceNode: params.nodeCount,
    sinkNode: params.nodeCount + 1,
  }

  for (let row = 0; row < state.rows; row += 1) {
    for (let column = 0; column < state.columns; column += 1) {
      const cell = row * state.columns + column

      if (state.kinds[cell] !== VARIABLE_KIND) {
        continue
      }

      addNodeEdges({ state, cell, column, row })
    }
  }

  return lists
}
