import { isNil } from 'lodash-es'

import type { FlatNode, FlatSource } from './flat-graph'
import { resolveInput } from './resolve'
import { type Filler, fillerOf, type TraceContext } from './trace'
import { typeText } from './workflow'

const CONTEXT_NODE = /^Context\b.*\(rgthree\)$/

export function isContextNode(flat: FlatNode): boolean {
  return CONTEXT_NODE.test(flat.node.type)
}

interface NamedValue {
  flat: FlatNode
  name: string
}

function slotNamed(flat: FlatNode, name: string): number {
  return (flat.node.outputs ?? []).findIndex((output) => {
    return output.name?.toLowerCase() === name
  })
}

/** The first context before this one that holds the value. */
function earlier(context: TraceContext, value: NamedValue): FlatSource | null {
  const { flat, name } = value

  const contexts = (flat.node.inputs ?? []).filter((input) => {
    return typeText(input.type) === 'RGTHREE_CONTEXT'
  })

  for (const input of contexts) {
    const from = resolveInput({ ...context, flat, input })?.from

    if (!isNil(from) && slotNamed(from, name) >= 0) {
      return { from, slot: slotNamed(from, name) }
    }
  }

  return null
}

/**
 * Context nodes carry many named values along one wire. An output gives the value of the input
 * with the same name, or else what the context before it holds under that name.
 */
export function contextSteps(context: TraceContext, source: FlatSource): readonly Filler[] {
  const { from, slot } = source
  const name = from.node.outputs?.[slot]?.name?.toLowerCase() ?? ''

  const own = from.node.inputs?.find((input) => {
    return input.name.toLowerCase() === name && !isNil(input.link)
  })

  if (isNil(own)) {
    return [earlier(context, { flat: from, name })]
  }

  return [fillerOf({ context, flat: from, input: own })]
}
