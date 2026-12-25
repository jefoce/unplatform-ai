import { isNil } from 'lodash-es'

import {
  type FlatGraph,
  type FlatNode,
  type FlatSource,
  GET_NODES,
  instanceInput,
  MAX_HOPS,
  modeOf,
  type ModeOverrides,
  type Scope,
  scopeKey,
  SET_NODES,
} from './flat-graph'
import {
  isTypeMatch,
  MODE_BYPASSED,
  MODE_MUTED,
  MODE_ON,
  SUBGRAPH_INPUT_ID,
  SUBGRAPH_OUTPUT_ID,
  widgetValue,
  type WorkflowInput,
  type WorkflowLink,
  type WorkflowNode,
} from './workflow'

/** An unlinked field on a placed subgraph. */
export interface OuterBox {
  flat: FlatNode
  box: WorkflowInput
}

interface ResolveParams {
  graph: FlatGraph
  modes: ModeOverrides
  flat: FlatNode
  input: WorkflowInput

  /** Collects helpers and subgraph frames crossed on the way. */
  crossed?: Set<string>
}

/**
 * Finds the node output that really fills an input.
 * Follows subgraph borders, Set/Get pairs, reroutes and bypassed nodes the way ComfyUI does.
 */
export function resolveInput(params: ResolveParams): FlatSource | null {
  const end = followInput(params)

  if (!isNil(end) && 'slot' in end) {
    return end
  }

  return null
}

/**
 * Like `resolveInput`, but also reports a box on the outside of a subgraph.
 * Authors put fields there so people never have to open the subgraph.
 */
export function followInput(params: ResolveParams): FlatSource | OuterBox | null {
  let place: InputPlace | null = { flat: params.flat, input: params.input, isFromInside: false }

  for (let hop = 0; hop < MAX_HOPS && !isNil(place); hop += 1) {
    const { flat, input }: InputPlace = place

    if (isNil(input)) {
      return null
    }

    if (isNil(input.link)) {
      return boxAt(place)
    }

    const next = followLink(params, { scope: flat.scope, link: flat.scope.links.get(input.link) })

    if (!isNil(next) && 'slot' in next) {
      return next
    }

    place = next
  }

  return null
}

interface InputPlace {
  flat: FlatNode
  input: WorkflowInput | null

  /** A bypassed subgraph also exposes its fields, but it only passes linked inputs through. */
  isFromInside: boolean
}

function boxAt(place: InputPlace): OuterBox | null {
  if (place.isFromInside && !isNil(place.input?.widget)) {
    return { flat: place.flat, box: place.input }
  }

  return null
}

interface LinkPlace {
  scope: Scope
  link: WorkflowLink | undefined
}

/** From one link to a real output, or to the next input to follow. */
function followLink(params: ResolveParams, place: LinkPlace): FlatSource | InputPlace | null {
  let { scope, link } = place

  for (let depth = 0; depth < MAX_HOPS && !isNil(link); depth += 1) {
    if (link.originId === SUBGRAPH_INPUT_ID) {
      return outerInput(scope, { slot: link.originSlot, crossed: params.crossed })
    }

    const origin = params.graph.nodes.get(scopeKey(scope.path, link.originId))

    if (isNil(origin)) {
      return null
    }

    const inner = params.graph.scopes.get(origin.key)
    const isEntered = !isNil(inner) && modeOf(origin, params.modes) === MODE_ON

    if (!isEntered) {
      return throughNode(params, { from: origin, slot: link.originSlot })
    }

    params.crossed?.add(origin.key)
    link = innerLink(inner, link.originSlot)
    scope = inner
  }

  return null
}

interface OuterInputParams {
  slot: number
  crossed: Set<string> | undefined
}

/** Leaves a subgraph through one of its inputs. */
function outerInput(scope: Scope, params: OuterInputParams): InputPlace | null {
  const { slot, crossed } = params
  const outer = scope.instance

  if (isNil(outer)) {
    return null
  }

  crossed?.add(outer.key)

  return { flat: outer, input: instanceInput(scope, slot), isFromInside: true }
}

/** The link inside a subgraph that feeds one of its outputs. */
function innerLink(inner: Scope, slot: number): WorkflowLink | undefined {
  return [...inner.links.values()].find((item) => {
    return item.targetId === SUBGRAPH_OUTPUT_ID && item.targetSlot === slot
  })
}

const PASS_NODES: readonly string[] = ['Reroute', 'Reroute (rgthree)', ...SET_NODES]

/** What a node on the way does: end the search, pass one input through, or stop it. */
function throughNode(params: ResolveParams, source: FlatSource): FlatSource | InputPlace | null {
  const { modes, crossed } = params
  const { from, slot } = source
  const mode = modeOf(from, modes)

  if (mode === MODE_MUTED) {
    return null
  }

  if (GET_NODES.includes(from.node.type)) {
    return throughSetNode(params, from)
  }

  if (PASS_NODES.includes(from.node.type)) {
    crossed?.add(from.key)

    return { flat: from, input: from.node.inputs?.[0] ?? null, isFromInside: false }
  }

  if (mode === MODE_BYPASSED) {
    return { flat: from, input: passThroughInput(from.node, slot), isFromInside: false }
  }

  return source
}

function throughSetNode(params: ResolveParams, getter: FlatNode): InputPlace | null {
  const { graph, crossed } = params
  const name = widgetValue(getter.node, { index: 0, name: 'Constant' })
  const setter = graph.setNodes.get(String(name))

  crossed?.add(getter.key)

  if (isNil(setter)) {
    return null
  }

  crossed?.add(setter.key)

  return { flat: setter, input: setter.node.inputs?.[0] ?? null, isFromInside: false }
}

/** ComfyUI rule for a bypassed node: same slot first, then the first input of that type. */
function passThroughInput(node: WorkflowNode, slot: number): WorkflowInput | null {
  const type = node.outputs?.[slot]?.type
  const inputs = node.inputs ?? []
  const same = inputs[slot]

  if (!isNil(same) && isTypeMatch(same.type, type)) {
    return same
  }

  return (
    inputs.find((input) => {
      return isTypeMatch(input.type, type)
    }) ?? null
  )
}
