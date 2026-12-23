import 'server-only'

export const FLOW_EPSILON = 1e-9

interface MinCutEdgeList {
  from: readonly number[]
  to: readonly number[]
  capacity: readonly number[]
}

export interface MinCutParams {
  nodeCount: number
  source: number
  sink: number
  edges: MinCutEdgeList
}

export interface FlowGraph {
  head: Int32Array
  next: Int32Array
  to: Int32Array
  capacity: Float64Array
  arcCount: number
}

interface BuildGraphParams {
  nodeCount: number
  edges: MinCutEdgeList
}

interface ArcParams {
  graph: FlowGraph
  from: number
  to: number
  capacity: number
}

interface HeadParams {
  graph: FlowGraph
  u: number
}

interface ReachableParams {
  graph: FlowGraph
  source: number
}

interface AppendReachableParams {
  graph: FlowGraph
  reachable: Uint8Array
  queue: Int32Array
  u: number
  write: number
}

interface AppendQueueParams {
  reachable: Uint8Array
  queue: Int32Array
  target: number
  write: number
}

export function headEdge(params: HeadParams): number {
  const { graph, u } = params

  return graph.head[u] ?? -1
}

function addArc(params: ArcParams): void {
  const { graph, from, to, capacity } = params
  const arc = graph.arcCount

  graph.to[arc] = to
  graph.capacity[arc] = capacity
  graph.next[arc] = headEdge({ graph, u: from })
  graph.head[from] = arc
  graph.arcCount += 1
}

export function buildFlowGraph(params: BuildGraphParams): FlowGraph {
  const { nodeCount, edges } = params
  const arcTotal = edges.from.length * 2

  const graph: FlowGraph = {
    head: new Int32Array(nodeCount).fill(-1),
    next: new Int32Array(arcTotal),
    to: new Int32Array(arcTotal),
    capacity: new Float64Array(arcTotal),
    arcCount: 0,
  }

  for (let index = 0; index < edges.from.length; index += 1) {
    const from = edges.from[index] ?? 0
    const to = edges.to[index] ?? 0
    const capacity = edges.capacity[index] ?? 0

    addArc({ graph, from, to, capacity })
    addArc({ graph, from: to, to: from, capacity: 0 })
  }

  return graph
}

function appendQueue(params: AppendQueueParams): number {
  const { reachable, queue, target, write } = params

  if (reachable[target] !== 0) {
    return write
  }

  reachable[target] = 1
  queue[write] = target

  return write + 1
}

function appendReachable(params: AppendReachableParams): number {
  const { graph, reachable, queue, u, write } = params
  let currentWrite = write
  let edge = headEdge({ graph, u })

  while (edge !== -1) {
    const capacity = graph.capacity[edge] ?? 0
    const target = graph.to[edge] ?? -1

    if (capacity > FLOW_EPSILON) {
      currentWrite = appendQueue({ reachable, queue, target, write: currentWrite })
    }

    edge = graph.next[edge] ?? -1
  }

  return currentWrite
}

export function reachableNodes(params: ReachableParams): Uint8Array {
  const { graph, source } = params
  const reachable = new Uint8Array(graph.head.length)
  const queue = new Int32Array(graph.head.length)
  let head = 0
  let write = 1

  reachable[source] = 1
  queue[0] = source

  while (head < write) {
    const u = queue[head] ?? source

    head += 1
    write = appendReachable({ graph, reachable, queue, u, write })
  }

  return reachable
}
