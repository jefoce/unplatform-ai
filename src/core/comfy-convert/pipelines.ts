import { isEmpty, isNil } from 'lodash-es'

import { appModeOutputs } from './app-mode'
import { type Closure, closureOf } from './closure'
import { allOn, type FlatGraph, type FlatNode } from './flat-graph'
import { type Cluster } from './plan-types'
import { MODE_ON } from './workflow'

interface WorkCluster extends Cluster {
  work: Set<string>
}

/** Save nodes, unless there are none or they are all switched off next to a preview that is on. */
function bestOutputs(everything: FlatNode[]): FlatNode[] {
  const savers = everything.filter((flat) => {
    return flat.facts.output?.isPreview !== true
  })

  if (isEmpty(savers)) {
    return everything
  }

  // Editors also count as end nodes, so only something called a preview may win.
  const previews = everything.filter((flat) => {
    return isOn(flat) && /preview/i.test(flat.node.type)
  })

  if (savers.some(isOn) || isEmpty(previews)) {
    return savers
  }

  return previews
}

function isOn(flat: FlatNode): boolean {
  return flat.node.mode === MODE_ON
}

/**
 * Splits the canvas into separate pipelines, each with one or more result nodes.
 * `savers` leaves previews out when a save node shows the finished result.
 */
export function findPipelines(graph: FlatGraph, kind: 'savers' | 'all'): Cluster[] {
  const everything = [...graph.nodes.values()].filter((flat) => {
    return !isNil(flat.facts.output)
  })

  const picked = appModeOutputs(graph)

  let outputs = everything

  if (kind === 'savers') {
    outputs = bestOutputs(everything)
  }

  if (picked.size > 0) {
    outputs = everything.filter((flat) => {
      return picked.has(flat.key)
    })
  } else {
    outputs = withoutInnerSteps(graph, outputs)
  }

  const isAnyOn = outputs.some(isOn)

  const modes = allOn(graph)
  const shared = sharedNodes(graph)
  const clusters: WorkCluster[] = []

  for (const flat of outputs) {
    if (isAnyOn && flat.node.mode !== MODE_ON) {
      continue
    }

    const work = workNodes({
      closure: closureOf({ graph, modes, start: flat }),
      output: flat,
      shared,
    })

    const match = clusters.find((cluster) => {
      return [...work].some((key) => {
        return cluster.work.has(key)
      })
    })

    if (isNil(match)) {
      clusters.push({ outputs: [flat], isSavedOff: flat.node.mode !== MODE_ON, work })
    } else {
      match.outputs.push(flat)

      work.forEach((key) => {
        match.work.add(key)
      })
    }
  }

  return clusters
}

/** A save node inside a subgraph is a step of the result outside it, unless nothing outside uses it. */
function withoutInnerSteps(graph: FlatGraph, outputs: FlatNode[]): FlatNode[] {
  const modes = allOn(graph)

  const top = outputs.filter((flat) => {
    return isEmpty(flat.scope.path)
  })

  const used = new Set(
    top.flatMap((flat) => {
      return [...closureOf({ graph, modes, start: flat }).touched]
    }),
  )

  return outputs.filter((flat) => {
    return isEmpty(flat.scope.path) || !used.has(flat.key.split(':')[0] ?? '')
  })
}

/** Everything behind a Set node is a part many pipelines borrow, such as the model. */
function sharedNodes(graph: FlatGraph): Set<string> {
  const modes = allOn(graph)

  return new Set(
    [...graph.setNodes.values()].flatMap((flat) => {
      return [...closureOf({ graph, modes, start: flat }).nodes.keys()]
    }),
  )
}

interface WorkNodesParams {
  closure: Closure
  output: FlatNode
  shared: ReadonlySet<string>
}

/** Nodes that belong to one pipeline only. */
function workNodes(params: WorkNodesParams): Set<string> {
  const { closure, output, shared } = params

  const keys = [...closure.nodes.values()]
    .filter((flat) => {
      return flat.key !== output.key && !shared.has(flat.key) && isOwnWork(flat)
    })
    .map((flat) => {
      return flat.key
    })

  return new Set(keys)
}

/** Two results from one file belong together. A model loader says nothing, many parts use it. */
function isOwnWork(flat: FlatNode): boolean {
  return !isNil(flat.facts.loader) || !/loader/i.test(flat.node.type)
}
