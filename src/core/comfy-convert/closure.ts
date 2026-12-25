import { isNil } from 'lodash-es'

import { type FlatEdge, type FlatGraph, type FlatNode, type ModeOverrides } from './flat-graph'
import { resolveInput } from './resolve'

export interface Closure {
  edges: FlatEdge[]

  /** The nodes below plus the helpers and subgraph frames around them. */
  touched: Set<string>

  /** Real nodes that run for this output. */
  nodes: Map<string, FlatNode>
}

interface ClosureParams {
  graph: FlatGraph
  modes: ModeOverrides
  start: FlatNode
}

/** Everything that has to run for one output node. */
export function closureOf(params: ClosureParams): Closure {
  const { graph, modes, start } = params
  const nodes = new Map<string, FlatNode>()
  const touched = new Set<string>()
  const edges: FlatEdge[] = []
  const pending = [start]

  for (let flat = pending.pop(); !isNil(flat); flat = pending.pop()) {
    if (nodes.has(flat.key)) {
      continue
    }

    nodes.set(flat.key, flat)
    touched.add(flat.key)

    for (let outer = flat.scope.instance; !isNil(outer); outer = outer.scope.instance) {
      touched.add(outer.key)
    }

    for (const input of flat.node.inputs ?? []) {
      const source = resolveInput({ graph, modes, flat, input, crossed: touched })

      if (!isNil(source)) {
        edges.push({ ...source, to: flat, input })
        pending.push(source.from)
      }
    }
  }

  return { nodes, touched, edges }
}
