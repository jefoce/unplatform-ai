import { isNil } from 'lodash-es'

import { type Closure } from './closure'
import { type FlatEdge, type FlatNode } from './flat-graph'
import { typeText } from './workflow'

type PromptRole = 'positive' | 'negative' | 'other'

export function consumersOf(closure: Closure): Map<string, FlatEdge[]> {
  const map = new Map<string, FlatEdge[]>()

  for (const edge of closure.edges) {
    const id = `${edge.from.key}#${String(edge.slot)}`

    map.set(id, [...(map.get(id) ?? []), edge])
  }

  return map
}

interface WalkParams {
  consumers: ReadonlyMap<string, FlatEdge[]>
  start: FlatNode
  slot: number

  /** Return true to stop at this edge. */
  visit: (edge: FlatEdge) => boolean
}

/** Follows an output forward until every branch has been stopped or has ended. */
export function walkForward(params: WalkParams): void {
  const { consumers, start, slot, visit } = params
  const seen = new Set<string>()
  const pending = [`${start.key}#${String(slot)}`]

  for (let id = pending.shift(); !isNil(id); id = pending.shift()) {
    if (seen.has(id)) {
      continue
    }

    seen.add(id)

    const open = (consumers.get(id) ?? []).filter((edge) => {
      return !visit(edge)
    })

    for (const key of open.flatMap(outputKeys)) {
      pending.push(key)
    }
  }
}

function outputKeys(edge: FlatEdge): string[] {
  return (edge.to.node.outputs ?? []).map((_, slot) => {
    return `${edge.to.key}#${String(slot)}`
  })
}

/** Which side of a sampler an encoder feeds. `other` steers something else, such as a mask. */
export function promptRole(
  consumers: ReadonlyMap<string, FlatEdge[]>,
  encoder: FlatNode,
): PromptRole {
  // It makes the picture itself, so its text is the prompt.
  if (encoder.facts.isSampler) {
    return 'positive'
  }

  let hasPositive = false
  let hasNegative = false
  let hasSampler = false

  walkForward({
    consumers,
    start: encoder,
    slot: 0,
    visit: (edge) => {
      const kind = typeText(edge.from.node.outputs?.[edge.slot]?.type)

      if (
        edge.to.node.type === 'ConditioningZeroOut' ||
        !/CONDITIONING|GUIDER|EMBEDS|POSITIVE|NEGATIVE|PIPE|\*/i.test(kind)
      ) {
        return true
      }

      hasSampler ||= edge.to.facts.isSampler

      hasPositive ||= /^pos/i.test(edge.input.name)
      hasNegative ||= /^neg/i.test(edge.input.name)

      return /^(pos|neg)/i.test(edge.input.name) || edge.to.facts.isSampler
    },
  })

  if (hasNegative && !hasPositive) {
    return 'negative'
  }

  if (hasPositive || hasSampler) {
    return 'positive'
  }

  return 'other'
}
