import { isNil, uniqBy } from 'lodash-es'

import type { FlatNode } from './flat-graph'
import type { SizeRule } from './node-table'
import { planDuration } from './plan-duration'
import { planLength } from './plan-length'
import { type ModelContext, type ModelPlan } from './plan-types'
import { type Target, targetKey } from './trace'
import { type NumberTrace, targetNumber, traceNumber } from './trace-number'
import { widgetValue } from './workflow'

function sharedKeys(left: NumberTrace, right: NumberTrace): boolean {
  const keys = new Set(left.targets.map(targetKey))

  return right.targets.some((target) => {
    return keys.has(targetKey(target))
  })
}

function firstNumber(targets: Target[]): number | null {
  for (const target of targets) {
    const value = targetNumber(target)

    if (!isNil(value) && value > 0) {
      return value
    }
  }

  return null
}

interface SizedNode {
  flat: FlatNode
  rule: SizeRule
}

interface SizedParams extends SizedNode {
  context: ModelContext
  plan: ModelPlan
}

interface SizeBoxes {
  width: Target[]
  height: Target[]
}

/** The boxes behind one node's width and height, or none when one box drives both. */
function sizeBoxes(params: SizedParams): SizeBoxes {
  const { context, plan, flat, rule } = params
  const trace = { graph: context.graph, modes: plan.modes }

  const width = traceNumber({
    context: trace,
    flat,
    field: 'width',
    widget: rule.width,
    axis: 'width',
  })

  const height = traceNumber({
    context: trace,
    flat,
    field: 'height',
    widget: rule.height,
    axis: 'height',
  })

  if (sharedKeys(width, height)) {
    plan.notes.push('Width and height share one box, so the size stays as saved.')

    return { width: [], height: [] }
  }

  return { width: width.targets, height: height.targets }
}

export function planSize(context: ModelContext, plan: ModelPlan): void {
  const sized = [...plan.closure.nodes.values()].flatMap((flat) => {
    if (isNil(flat.facts.size)) {
      return []
    }

    return [{ flat, rule: flat.facts.size }]
  })

  const boxes = sized.map((item) => {
    return sizeBoxes({ context, plan, ...item })
  })

  planLength(context, plan)

  const width = uniqBy(
    boxes.flatMap((item) => {
      return item.width
    }),
    targetKey,
  )

  const height = uniqBy(
    boxes.flatMap((item) => {
      return item.height
    }),
    targetKey,
  )

  const across = firstNumber(width)
  const down = firstNumber(height)

  if (!isNil(across) && !isNil(down)) {
    plan.width = width
    plan.height = height
    plan.size = { width: across, height: down }
  } else if (!plan.isUtility) {
    plan.notes.push('The size follows the input file or the saved workflow.')
  }

  planFps(plan)
  planDuration(plan)
}

function planFps(plan: ModelPlan): void {
  const rule = plan.output.facts.output
  const place = { index: rule?.fpsWidget ?? -1, name: rule?.fps ?? '' }
  const saved = Number(widgetValue(plan.output.node, place))
  const linked = firstNumber(plan.fpsTargets)

  if (!isNil(linked)) {
    plan.fps = linked
  } else if (Number.isFinite(saved) && saved > 0) {
    plan.fps = saved
  }
}
