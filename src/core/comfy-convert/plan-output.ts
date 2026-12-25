import { isNil } from 'lodash-es'

import { closureOf } from './closure'
import { allOn, type FlatGraph, type FlatNode } from './flat-graph'
import type { BundleChoice } from './node-table'
import { ask, type ModelContext } from './plan-types'
import { sourceOf } from './trace'
import { choiceLabel } from './unpack'
import { nodeLabel } from './workflow'

/** A pipeline can save more than one result, for example before and after sharpening. */
export function chooseOutput(context: ModelContext): FlatNode {
  const { graph, cluster } = context
  const modes = allOn(graph)

  const ranked = cluster.outputs
    .map((flat) => {
      return { flat, count: closureOf({ graph, modes, start: flat }).nodes.size }
    })
    .toSorted((left, right) => {
      return right.count - left.count
    })

  const best = ranked[0]?.flat ?? context.output

  if (ranked.length < 2) {
    return best
  }

  const [answer] = ask(context, {
    id: `${context.id}.result`,
    kind: 'result',
    text: 'Which result should the app get?',
    options: ranked.map((item) => {
      return { value: item.flat.key, label: outputLabel(graph, item.flat) }
    }),
    isMulti: false,
    defaults: [best.key],
  })

  return (
    ranked.find((item) => {
      return item.flat.key === answer
    })?.flat ?? best
  )
}

/** Picks the finished result inside a private bundle. Asks when more than one output could be it. */
export function chooseBundle(context: ModelContext): BundleChoice | null {
  const choices = context.output.facts.output?.bundle ?? []
  const [first] = choices

  if (isNil(first) || choices.length < 2) {
    return first ?? null
  }

  const [answer] = ask(context, {
    id: `${context.id}.bundle`,
    kind: 'result',
    text: `Which output of ${nodeLabel(context.output.node)} is the finished result?`,
    options: choices.map((choice) => {
      return { value: choiceLabel(choice), label: choiceLabel(choice) }
    }),
    isMulti: false,
    defaults: [choiceLabel(first)],
  })

  return (
    choices.find((choice) => {
      return choiceLabel(choice) === answer
    }) ?? first
  )
}

function outputLabel(graph: FlatGraph, flat: FlatNode): string {
  const media = flat.facts.output?.media ?? 'images'
  const source = sourceOf({ context: { graph, modes: allOn(graph) }, flat, name: media })
  const label = `${nodeLabel(flat.node)} #${flat.key}`

  if (isNil(source)) {
    return label
  }

  return `${label}, after ${nodeLabel(source.from.node)}`
}
