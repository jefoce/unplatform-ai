import 'server-only'

import {
  buildFlowGraph,
  FLOW_EPSILON,
  type FlowGraph,
  headEdge,
  type MinCutParams,
  reachableNodes,
} from './seam-flow-graph'

interface LevelParams {
  graph: FlowGraph
  source: number
  sink: number
  level: Int32Array
  queue: Int32Array
}

interface QueueParams {
  graph: FlowGraph
  level: Int32Array
  queue: Int32Array
  u: number
  write: number
}

interface AppendLevelParams {
  level: Int32Array
  queue: Int32Array
  target: number
  write: number
  nextLevel: number
}

interface FlowState {
  graph: FlowGraph
  level: Int32Array
  current: Int32Array
  nodes: Int32Array
  edges: Int32Array
  source: number
  sink: number
  top: number
  flow: number
}

interface BlockingParams {
  graph: FlowGraph
  source: number
  sink: number
  level: Int32Array
  current: Int32Array
}

interface FindEdgeParams {
  state: FlowState
  u: number
}

interface PathParams {
  state: FlowState
  limit: number
}

interface ResidualParams {
  state: FlowState
  limit: number
  bottleneck: number
}

function appendLevel(params: AppendLevelParams): number {
  const { level, queue, target, write, nextLevel } = params

  if ((level[target] ?? -1) >= 0) {
    return write
  }

  level[target] = nextLevel
  queue[write] = target

  return write + 1
}

function enqueueLevelNeighbours(params: QueueParams): number {
  const { graph, level, queue, u, write } = params
  const nextLevel = (level[u] ?? 0) + 1
  let currentWrite = write
  let edge = headEdge({ graph, u })

  while (edge !== -1) {
    const capacity = graph.capacity[edge] ?? 0
    const target = graph.to[edge] ?? -1

    if (capacity > FLOW_EPSILON) {
      currentWrite = appendLevel({ level, queue, target, write: currentWrite, nextLevel })
    }

    edge = graph.next[edge] ?? -1
  }

  return currentWrite
}

function buildLevels(params: LevelParams): boolean {
  const { graph, source, sink, level, queue } = params

  level.fill(-1)
  level[source] = 0
  queue[0] = source
  let head = 0
  let write = 1

  while (head < write) {
    const u = queue[head] ?? source

    head += 1
    write = enqueueLevelNeighbours({ graph, level, queue, u, write })
  }

  return (level[sink] ?? -1) >= 0
}

function findAdmissibleEdge(params: FindEdgeParams): number {
  const { state, u } = params
  const { graph, level } = state
  let edge = state.current[u] ?? -1

  while (edge !== -1) {
    const capacity = graph.capacity[edge] ?? 0
    const target = graph.to[edge] ?? -1

    if (capacity > FLOW_EPSILON && (level[target] ?? -1) === (level[u] ?? 0) + 1) {
      break
    }

    edge = graph.next[edge] ?? -1
  }

  state.current[u] = edge

  return edge
}

function findBottleneck(state: FlowState, limit: number): number {
  let bottleneck = Number.POSITIVE_INFINITY

  for (let depth = 0; depth < limit; depth += 1) {
    const edge = state.edges[depth] ?? -1
    const capacity = state.graph.capacity[edge] ?? 0

    bottleneck = Math.min(bottleneck, capacity)
  }

  return bottleneck
}

function findSaturatedDepth(state: FlowState, limit: number): number {
  for (let depth = 0; depth < limit; depth += 1) {
    const edge = state.edges[depth] ?? -1

    if ((state.graph.capacity[edge] ?? 0) <= FLOW_EPSILON) {
      return depth
    }
  }

  return limit
}

function pushResidual(params: ResidualParams): void {
  const { state, limit, bottleneck } = params

  for (let depth = 0; depth < limit; depth += 1) {
    const edge = state.edges[depth] ?? -1
    const capacity = state.graph.capacity[edge] ?? 0

    state.graph.capacity[edge] = capacity - bottleneck
    state.graph.capacity[edge ^ 1] = (state.graph.capacity[edge ^ 1] ?? 0) + bottleneck
  }
}

function pushPath(params: PathParams): void {
  const { state, limit } = params
  const bottleneck = findBottleneck(state, limit)

  if (!Number.isFinite(bottleneck) || bottleneck <= FLOW_EPSILON) {
    state.top -= 1

    return
  }

  pushResidual({ state, limit, bottleneck })
  state.flow += bottleneck
  const saturated = findSaturatedDepth(state, limit)

  if (saturated >= limit) {
    state.top -= 1

    return
  }

  state.top = saturated
  const parent = state.nodes[saturated] ?? state.source
  const edge = state.edges[saturated] ?? -1

  state.current[parent] = state.graph.next[edge] ?? -1
}

function descend(state: FlowState, edge: number): void {
  state.edges[state.top] = edge
  state.top += 1
  state.nodes[state.top] = state.graph.to[edge] ?? state.sink
}

function retreat(state: FlowState): void {
  const u = state.nodes[state.top] ?? state.source

  state.level[u] = -1
  state.top -= 1

  if (state.top < 0) {
    return
  }

  const parent = state.nodes[state.top] ?? state.source
  const edge = state.edges[state.top] ?? -1

  state.current[parent] = state.graph.next[edge] ?? -1
}

function createFlowState(params: BlockingParams): FlowState {
  const { graph, source, sink, level, current } = params
  const nodes = new Int32Array(graph.head.length)
  const edges = new Int32Array(graph.head.length)

  nodes[0] = source

  return { graph, level, current, nodes, edges, source, sink, top: 0, flow: 0 }
}

function sendBlockingFlow(params: BlockingParams): number {
  const state = createFlowState(params)

  while (state.top >= 0) {
    const u = state.nodes[state.top] ?? state.source

    if (u === state.sink) {
      pushPath({ state, limit: state.top })
      continue
    }

    const edge = findAdmissibleEdge({ state, u })

    if (edge !== -1) {
      descend(state, edge)
      continue
    }

    retreat(state)
  }

  return state.flow
}

/**
 * Solves the minimum cut and returns which nodes stay on the source side.
 */
export function solveMinCut(params: MinCutParams): Uint8Array {
  const { nodeCount, source, sink, edges } = params
  const graph = buildFlowGraph({ nodeCount, edges })
  const level = new Int32Array(nodeCount)
  const current = new Int32Array(nodeCount)
  const queue = new Int32Array(nodeCount)

  while (buildLevels({ graph, source, sink, level, queue })) {
    current.set(graph.head)
    sendBlockingFlow({ graph, source, sink, level, current })
  }

  return reachableNodes({ graph, source })
}
