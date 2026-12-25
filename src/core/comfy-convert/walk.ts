import { isEmpty, isNil } from 'lodash-es'

import type { FlatSource } from './flat-graph'
import { type Filler, type Target, targetKey } from './trace'

interface WalkBoxesParams {
  first: Filler

  /** Two outputs of one node can carry different things, so callers choose what counts as seen. */
  keyOf: (source: FlatSource) => string

  /** Returns boxes to keep and inputs to follow next. */
  visit: (source: FlatSource) => readonly Filler[]
}

/** Follows links backwards until every branch ends in a box the app can fill. */
export function walkBoxes(params: WalkBoxesParams): Target[] {
  const { first, keyOf, visit } = params
  const found = new Map<string, Target>()
  const seen = new Set<string>()
  const pending: Filler[] = [first]

  while (!isEmpty(pending)) {
    const filler = pending.pop()

    if (isNil(filler)) {
      continue
    }

    if ('target' in filler) {
      found.set(targetKey(filler.target), filler.target)
      continue
    }

    const key = keyOf(filler)

    if (!seen.has(key)) {
      seen.add(key)

      for (const next of visit(filler)) {
        pending.push(next)
      }
    }
  }

  return [...found.values()]
}
