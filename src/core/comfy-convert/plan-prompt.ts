import { isEmpty, isNil } from 'lodash-es'

import { appModeInputs } from './app-mode'
import { TEXT_BUILDERS } from './node-table'
import { ask, type ModelContext, type ModelPlan } from './plan-types'
import { consumersOf, promptRole } from './prompt-role'
import { type Target, targetKey, targetLabel, targetText } from './trace'
import { textTargets } from './trace-text'
import { nodeLabel } from './workflow'

/** Higher means more likely to be the box the author types the prompt into. */
function promptScore(target: Target, picked: ReadonlySet<string>): number {
  const label = nodeLabel(target.flat.node)
  let field = ''

  if (target.how === 'field') {
    field = target.field
  }

  let score = 0

  if (picked.has(target.flat.key)) {
    score += 100
  }

  if (isEmpty(target.flat.scope.path)) {
    score += 10
  }

  if (target.how === 'field' && /prompt|text/i.test(target.field)) {
    score += 3
  }

  if (/prompt/i.test(label)) {
    score += 3
  }

  if (
    /system|instruction|negative/i.test(`${label} ${field}`) ||
    targetText(target).length > 1500
  ) {
    score -= 8
  }

  if (TEXT_BUILDERS.includes(target.flat.node.type)) {
    score -= 2
  }

  return score
}

interface PromptBoxes {
  positive: Map<string, Target>
  negative: Map<string, Target>
}

/** Sorts every prompt box by the side of the sampler it feeds. */
function collectBoxes(context: ModelContext, plan: ModelPlan): PromptBoxes {
  const trace = { graph: context.graph, modes: plan.modes }
  const consumers = consumersOf(plan.closure)
  const boxes: PromptBoxes = { positive: new Map(), negative: new Map() }

  const encoders = [...plan.closure.nodes.values()].filter((flat) => {
    return !isNil(flat.facts.encoder)
  })

  for (const flat of encoders) {
    const role = promptRole(consumers, flat)

    if (role === 'other') {
      plan.notes.push(
        `${nodeLabel(flat.node)} keeps its saved text, because it does not feed the generator.`,
      )

      continue
    }

    for (const target of textTargets(trace, flat)) {
      boxes[role].set(targetKey(target), target)
    }
  }

  return boxes
}

interface RankedBox {
  target: Target
  score: number
}

/** A box inside a subgraph is the author's own wording, so it never competes with one outside. */
const CLEAR_LEAD = 8

export function planPrompt(context: ModelContext, plan: ModelPlan): void {
  const { positive, negative } = collectBoxes(context, plan)
  const picked = appModeInputs(context.graph)

  const own = [...positive.values()].filter((target) => {
    return !negative.has(targetKey(target))
  })

  let boxes = own

  plan.negative = [...negative.values()][0] ?? null

  // Some workflows build the negative text from the prompt. Then both start in the same box, and
  // the prompt keeps it.
  if (isEmpty(own)) {
    boxes = [...positive.values()]

    plan.negative =
      [...negative.values()].find((target) => {
        return !positive.has(targetKey(target))
      }) ?? null
  }

  const ranked = boxes
    .map((target) => {
      return { target, score: promptScore(target, picked) }
    })
    .toSorted((left, right) => {
      return right.score - left.score
    })

  const [best, second] = ranked

  if (isNil(best)) {
    if (!plan.isUtility) {
      plan.notes.push('No prompt box was found, so the app always uses the saved prompt.')
    }

    return
  }

  plan.prompts = [best.target]

  if (!isNil(second) && best.score - second.score < CLEAR_LEAD) {
    plan.prompts = askPrompts(context, ranked)
  }
}

/** Equal boxes are usually two stages of one picture, so by default all of them get the prompt. */
function askPrompts(context: ModelContext, ranked: readonly RankedBox[]): Target[] {
  const top = ranked.filter((box) => {
    return box.score === ranked[0]?.score
  })

  const answer = ask(context, {
    id: `${context.id}.prompt`,
    kind: 'prompt',
    text: 'Where does the prompt go?',
    options: ranked.map(({ target }) => {
      return { value: targetKey(target), label: targetLabel(target) }
    }),
    isMulti: true,
    defaults: top.map(({ target }) => {
      return targetKey(target)
    }),
  })

  const chosen = ranked.filter(({ target }) => {
    return answer.includes(targetKey(target))
  })

  const hasChoice = !isEmpty(chosen)
  const final = hasChoice ? chosen : top

  return final.map(({ target }) => {
    return target
  })
}
