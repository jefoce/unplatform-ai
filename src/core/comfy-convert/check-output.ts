import { isNil } from 'lodash-es'

import { closureOf } from './closure'
import { type FlatGraph, type FlatNode, modeOf } from './flat-graph'
import { REFERENCE_SPLITTER } from './node-table'
import { followInput, resolveInput } from './resolve'
import { MODE_ON, nodeLabel } from './workflow'

const SAVED_MODES = new Map<string, number>()

interface SourceTypeParams {
  graph: FlatGraph
  flat: FlatNode
  name: string
}

function sourceType(params: SourceTypeParams): string | null {
  const { graph, flat, name } = params

  const input = flat.node.inputs?.find((item) => {
    return item.name === name
  })

  if (isNil(input)) {
    return null
  }

  return resolveInput({ graph, modes: SAVED_MODES, flat, input })?.from.node.type ?? null
}

/** True when a result node has a running model and something to save. This is what the pack needs. */
function isComplete(graph: FlatGraph, output: FlatNode): boolean {
  const hasMedia = !isNil(
    sourceType({ graph, flat: output, name: 'images' }) ??
      sourceType({ graph, flat: output, name: 'video' }),
  )

  return hasMedia && sourceType({ graph, flat: output, name: 'model' }) === 'UPAIModel'
}

/** `nodes` counts any of ours, `complete` only result nodes the pack would accept. */
export interface UpaiPairs {
  nodes: number
  complete: number
}

export function countUpaiPairs(graph: FlatGraph): UpaiPairs {
  const own = [...graph.nodes.values()].filter((flat) => {
    return flat.node.type.startsWith('UPAI')
  })

  const complete = own.filter((flat) => {
    return (
      flat.node.type === 'UPAIOutput' &&
      modeOf(flat, SAVED_MODES) === MODE_ON &&
      isComplete(graph, flat)
    )
  })

  return { complete: complete.length, nodes: own.length }
}

const ONE_PER_MODEL = ['UPAIPrompt', 'UPAISettings', 'UPAIStartFrame', 'UPAIEndFrame']

interface RequiredInput {
  graph: FlatGraph
  flat: FlatNode
  name: string
}

/** True when a required input gets no value: not from a wire, and not from a box on the node. */
function isEmptyInput(params: RequiredInput): boolean {
  const { graph, flat, name } = params

  const input = flat.node.inputs?.find((item) => {
    return item.name === name
  })

  // The file can leave an input out, for example when a newer version of the node added it.
  if (isNil(input)) {
    return flat.facts.sockets.includes(name)
  }

  return isNil(input.widget) && isNil(followInput({ graph, modes: SAVED_MODES, flat, input }))
}

/** The first required input on the way to the result that nothing fills. */
function emptyInput(graph: FlatGraph, nodes: readonly FlatNode[]): string | null {
  for (const flat of nodes) {
    const name = flat.facts.required?.find((item) => {
      return isEmptyInput({ graph, flat, name: item })
    })

    if (!isNil(name)) {
      return `${nodeLabel(flat.node)} needs "${name}", and nothing is connected to it.`
    }
  }

  return null
}

/** A file loader the app could not take over. The copy would keep using the author's file. */
function oldLoader(nodes: readonly FlatNode[]): string | null {
  const loader = nodes.find((flat) => {
    const isFilled = !isNil(flat.facts.loader?.imageInput)

    return (!isNil(flat.facts.loader) && !isFilled) || flat.node.type === REFERENCE_SPLITTER
  })

  if (isNil(loader)) {
    return null
  }

  return `${nodeLabel(loader.node)} gives something the app cannot replace, so the copy would keep using the saved file.`
}

/** Checks one new result node the way the pack will. Returns the reason it would be refused. */
export function outputProblem(graph: FlatGraph, output: FlatNode): string | null {
  if (!isComplete(graph, output)) {
    return 'The result could not be connected.'
  }

  const nodes = [...closureOf({ graph, modes: SAVED_MODES, start: output }).nodes.values()]

  const types = nodes.map((flat) => {
    return flat.node.type
  })

  const double = ONE_PER_MODEL.find((type) => {
    return types.indexOf(type) !== types.lastIndexOf(type)
  })

  if (!isNil(double)) {
    return 'It shares an input with another selected part. Convert it on its own.'
  }

  if (!types.includes('UPAISettings')) {
    return 'The settings could not be connected.'
  }

  return oldLoader(nodes) ?? emptyInput(graph, nodes)
}
