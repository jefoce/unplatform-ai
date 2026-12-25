import { isEmpty, isNil, partition } from 'lodash-es'

import { isOneOf } from '../guards'
import type { FlatNode } from './flat-graph'
import type { FrameRule } from './node-table'
import {
  ask,
  LENGTH_UNITS,
  type LengthPlan,
  type LengthUnit,
  type ModelContext,
  type ModelPlan,
} from './plan-types'
import type { TimingRule } from './timing-facts'
import { type Target, targetKey, targetLabel } from './trace'
import { type NumberTrace, targetNumber, traceNumber } from './trace-number'
import { nodeLabel } from './workflow'

const NO_RULE: FrameRule = { mod: 1, add: 0 }

/** No clip runs longer than this many seconds, so a larger number must be frames. */
const MAX_SECONDS = 60

const KEEP = 'keep'

/** One node that sets a length, and the boxes a person would edit to change it. */
interface Candidate {
  rule: TimingRule
  found: NumberTrace

  /** The box for the length. Null when a source file or several boxes decide it. */
  target: Target | null

  /** Frame rate boxes that are part of the same formula. */
  rates: Target[]
}

interface TimedNode {
  flat: FlatNode
  rule: TimingRule
}

interface ReadParams extends TimedNode {
  plan: ModelPlan
}

/** A candidate whose box is known. */
interface BoxCandidate extends Candidate {
  target: Target
}

function timedNodes(plan: ModelPlan): TimedNode[] {
  const timed = [...plan.closure.nodes.values()].flatMap((flat) => {
    if (isNil(flat.facts.timing)) {
      return []
    }

    return [{ flat, rule: flat.facts.timing }]
  })

  // The node that also sets the size is the surest one, so it comes first.
  const [sized, others] = partition(timed, ({ flat }) => {
    return !isNil(flat.facts.size)
  })

  return [...sized, ...others]
}

function readCandidate(context: ModelContext, params: ReadParams): Candidate {
  const { plan, flat, rule } = params

  const found = traceNumber({
    context: { graph: context.graph, modes: plan.modes },
    flat,
    field: rule.field,
    widget: rule.widget,
    axis: 'length',
  })

  const [rates, rest] = partition(found.targets, (target) => {
    return /fps|frame ?rate/i.test(nodeLabel(target.flat.node))
  })

  const [target] = rest

  if (isNil(target) || rest.length > 1) {
    return { rule, found, rates, target: null }
  }

  return { rule, found, rates, target }
}

/** Two boxes can each set a length. Only the user knows which one the finished clip follows. */
function chooseCandidate(context: ModelContext, candidates: Candidate[]): BoxCandidate | null {
  const boxes = new Map<string, BoxCandidate>()

  for (const { target, ...rest } of candidates) {
    if (!isNil(target) && !boxes.has(targetKey(target))) {
      boxes.set(targetKey(target), { ...rest, target })
    }
  }

  const [first] = boxes.values()

  if (isNil(first) || boxes.size < 2) {
    return first ?? null
  }

  const [answer] = ask(context, {
    id: `${context.id}.length-box`,
    kind: 'length',
    text: 'Which box sets the length of the video?',
    options: [
      ...[...boxes].map(([value, { target }]) => {
        return { value, label: `${targetLabel(target)}: ${String(targetNumber(target) ?? '?')}` }
      }),
      { value: KEEP, label: 'Keep the saved length' },
    ],
    isMulti: false,
    // Changing only one of several clips can break the result, so nothing changes without an answer.
    defaults: [KEEP],
  })

  return boxes.get(answer ?? '') ?? null
}

/** Finds the box that sets the length. This works without a size, which many services never ask for. */
export function planLength(context: ModelContext, plan: ModelPlan): void {
  const candidates = timedNodes(plan).map((item) => {
    return readCandidate(context, { plan, ...item })
  })

  if (plan.kind !== 'video' || isEmpty(candidates)) {
    return
  }

  const chosen = chooseCandidate(context, candidates)

  plan.fpsTargets.push(...((chosen ?? candidates[0])?.rates ?? []))

  if (!isNil(chosen)) {
    plan.length = lengthPlan(context, chosen)
  }

  if (isNil(plan.length)) {
    plan.notes.push('The length stays as saved.')
  }
}

function lengthPlan(context: ModelContext, chosen: BoxCandidate): LengthPlan | null {
  const { target, rule, found } = chosen
  const value = targetNumber(target)

  // Zero often means "automatic" or "as long as the source". The app cannot send that back.
  if (isNil(value) || value <= 0) {
    return null
  }

  // A "duration" this high is no number of seconds, so its unit is not known.
  if (rule.unit === 'seconds' && value > MAX_SECONDS) {
    return null
  }

  return {
    target,
    value,
    unit: lengthUnit({ context, target, found, rule }),
    isDecimal: rule.isDecimal && target.how === 'field',
    hasFormula: found.hasFormula,
    frames: rule.frames ?? NO_RULE,
    limits: { unit: rule.unit, min: rule.min, max: rule.max, step: rule.step },
  }
}

interface UnitParams {
  context: ModelContext
  target: Target
  found: NumberTrace
  rule: TimingRule
}

function lengthUnit(params: UnitParams): LengthUnit {
  const { context, target, found, rule } = params

  if (rule.unit === 'seconds') {
    return 'seconds'
  }

  const label = nodeLabel(target.flat.node)
  const isFloatBox = target.how === 'output' && /float/i.test(target.flat.node.type)

  if (!found.hasFormula) {
    return 'frames'
  }

  if (isFloatBox || /duration|second/i.test(label)) {
    return 'seconds'
  }

  const value = targetNumber(target) ?? 0
  let guess: LengthUnit = 'frames'

  if (value <= MAX_SECONDS) {
    guess = 'seconds'
  }

  const [answer] = ask(context, {
    id: `${context.id}.length`,
    kind: 'length',
    text: `${label} is ${String(value)}. Is that seconds or frames?`,
    options: [
      { value: 'seconds', label: 'Seconds' },
      { value: 'frames', label: 'Frames' },
    ],
    isMulti: false,
    defaults: [guess],
  })

  if (isOneOf(LENGTH_UNITS, answer)) {
    return answer
  }

  return guess
}
