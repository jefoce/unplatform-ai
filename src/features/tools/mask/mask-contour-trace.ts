import { isEmpty, isNil } from 'lodash-es'

export interface ContourPoint {
  x: number
  y: number
}

interface Segment {
  a: ContourPoint
  b: ContourPoint
}

interface CellEdges {
  top: ContourPoint
  right: ContourPoint
  bottom: ContourPoint
  left: ContourPoint
}

type EdgeKey = keyof CellEdges

const CELL_SEGMENTS: Record<number, [EdgeKey, EdgeKey][]> = {
  1: [['left', 'top']],
  2: [['top', 'right']],
  3: [['left', 'right']],
  4: [['right', 'bottom']],
  5: [
    ['left', 'top'],
    ['right', 'bottom'],
  ],
  6: [['top', 'bottom']],
  7: [['left', 'bottom']],
  8: [['left', 'bottom']],
  9: [['top', 'bottom']],
  10: [
    ['top', 'right'],
    ['bottom', 'left'],
  ],
  11: [['right', 'bottom']],
  12: [['left', 'right']],
  13: [['top', 'right']],
  14: [['left', 'top']],
}

interface GridParams {
  mask: Uint8Array
  width: number
  x: number
  y: number
}

function isSelected(params: GridParams): boolean {
  const { mask, width, x, y } = params

  return (mask[y * width + x] ?? 0) > 127
}

interface EdgesParams {
  gx: number
  gy: number
  step: number
}

function edgesOf(params: EdgesParams): CellEdges {
  const { gx, gy, step } = params

  return {
    top: { x: (gx + 0.5) * step, y: gy * step },
    right: { x: (gx + 1) * step, y: (gy + 0.5) * step },
    bottom: { x: (gx + 0.5) * step, y: (gy + 1) * step },
    left: { x: gx * step, y: (gy + 0.5) * step },
  }
}

function segmentsOf(caseIndex: number, edges: CellEdges): Segment[] {
  const pairs = CELL_SEGMENTS[caseIndex]

  if (isNil(pairs)) {
    return []
  }

  return pairs.map(([from, to]) => {
    return { a: edges[from], b: edges[to] }
  })
}

function cellCaseOf(corners: readonly boolean[]): number {
  let result = 0

  for (const [index, isSet] of corners.entries()) {
    if (isSet) {
      result += 2 ** index
    }
  }

  return result
}

function pointKey(point: ContourPoint): string {
  return `${point.x.toFixed(3)}:${point.y.toFixed(3)}`
}

interface IncidentIndex {
  incident: Map<string, number[]>
}

function buildIncidents(segments: Segment[]): IncidentIndex {
  const incident = new Map<string, number[]>()

  for (const [index, segment] of segments.entries()) {
    for (const point of [segment.a, segment.b]) {
      const key = pointKey(point)
      const list = incident.get(key) ?? []

      list.push(index)
      incident.set(key, list)
    }
  }

  return { incident }
}

interface WalkParams {
  seed: Segment
  segments: Segment[]
  incident: Map<string, number[]>
  used: Set<number>
}

function nextPoint(segment: Segment | undefined, point: ContourPoint): ContourPoint {
  if (isNil(segment)) {
    return point
  }

  const isSameStart = pointKey(segment.a) === pointKey(point)

  if (isSameStart) {
    return segment.b
  }

  return segment.a
}

function walkLoop(params: WalkParams): ContourPoint[] {
  const { seed, segments, incident, used } = params
  const loop: ContourPoint[] = [seed.a]
  const startKey = pointKey(seed.a)
  let point = seed.b

  for (let guard = 0; guard < segments.length + 1; guard += 1) {
    loop.push(point)

    if (pointKey(point) === startKey) {
      loop.pop()

      return loop
    }

    const key = pointKey(point)

    const nextIndex = (incident.get(key) ?? []).find((index) => {
      return !used.has(index)
    })

    if (isNil(nextIndex)) {
      return []
    }

    used.add(nextIndex)
    point = nextPoint(segments[nextIndex], point)
  }

  return []
}

interface TraceParams {
  mask: Uint8Array
  width: number
  height: number
  step: number
}

/**
 * Links marching squares cell segments into closed loops at the mask edge.
 */
export function traceContours(params: TraceParams): ContourPoint[][] {
  const { mask, width, height, step } = params
  const segments: Segment[] = []
  const cols = Math.ceil(width / step)
  const rows = Math.ceil(height / step)

  for (let gy = 0; gy < rows; gy += 1) {
    for (let gx = 0; gx < cols; gx += 1) {
      const corners = [
        isSelected({ mask, width, x: gx * step, y: gy * step }),
        isSelected({ mask, width, x: Math.min(width - 1, (gx + 1) * step), y: gy * step }),
        isSelected({
          mask,
          width,
          x: Math.min(width - 1, (gx + 1) * step),
          y: Math.min(height - 1, (gy + 1) * step),
        }),
        isSelected({ mask, width, x: gx * step, y: Math.min(height - 1, (gy + 1) * step) }),
      ]

      const edges = edgesOf({ gx, gy, step })

      segments.push(...segmentsOf(cellCaseOf(corners), edges))
    }
  }

  const { incident } = buildIncidents(segments)
  const used = new Set<number>()
  const loops: ContourPoint[][] = []

  for (const [seedIndex, seed] of segments.entries()) {
    if (used.has(seedIndex)) {
      continue
    }

    used.add(seedIndex)

    const loop = walkLoop({ seed, segments, incident, used })

    if (!isEmpty(loop)) {
      loops.push(loop)
    }
  }

  return loops
}
