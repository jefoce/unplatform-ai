import { isEmpty, isNil, uniqBy } from 'lodash-es'

import { type FlatNode, modeOf } from './flat-graph'
import { type ModelContext, type ModelPlan } from './plan-types'
import { fillerOf, inputNamed, type Target, targetKey, type TraceContext } from './trace'
import { MODE_ON, widgetValue } from './workflow'

/** The box that holds the seed of one node, or null when the node draws none. */
function seedTarget(plan: ModelPlan, params: SeedParams): Target | null {
  const { context, flat } = params
  const rule = flat.facts.seed
  const noise = widgetValue(flat.node, { index: 0, name: 'add_noise' })
  const isIdle = flat.node.type === 'KSamplerAdvanced' && noise === 'disable'

  if (isNil(rule) || isIdle || modeOf(flat, plan.modes) !== MODE_ON) {
    return null
  }

  const filler = fillerOf({ context, flat, input: inputNamed(flat, rule.field) })

  if (isNil(filler)) {
    return { how: 'field', flat, ...rule }
  }

  if ('target' in filler) {
    return filler.target
  }

  return { how: 'output', flat: filler.from, slot: filler.slot }
}

interface SeedParams {
  context: TraceContext
  flat: FlatNode
}

export function planSeeds(context: ModelContext, plan: ModelPlan): void {
  const trace = { graph: context.graph, modes: plan.modes }

  const targets = [...plan.closure.nodes.values()].flatMap((flat) => {
    return seedTarget(plan, { context: trace, flat }) ?? []
  })

  plan.seeds = uniqBy(targets, targetKey)

  if (isEmpty(plan.seeds) && !plan.isUtility) {
    plan.notes.push('No seed box was found, so the same request can give the same result.')
  }
}
