import { isEmpty, isNil, uniq } from 'lodash-es'

import { appModeWarnings } from './app-mode'
import { blockedReason } from './blocked-reason'
import { mainGroup, tidyName } from './canvas-groups'
import { closureOf } from './closure'
import { REFERENCE_SPLITTER } from './node-table'
import { numberPictures } from './number-pictures'
import { findPipelines } from './pipelines'
import { NO_CONTROL } from './plan-duration'
import { planMedia } from './plan-media'
import { chooseBundle, chooseOutput } from './plan-output'
import { planPrompt } from './plan-prompt'
import { toolRole } from './plan-role'
import { planSeeds } from './plan-seeds'
import { planSize } from './plan-size'
import { chooseModes } from './plan-steps'
import {
  type ModelContext,
  type ModelPlan,
  type PlanModelParams,
  type PlanParams,
  type Question,
  type WorkflowPlan,
} from './plan-types'
import { targetKey } from './trace'
import { nodeLabel, type WorkflowGroup } from './workflow'

const DEFAULT_FPS = 24

/** Reads a workflow and lists the models it can become, plus everything it is not sure about. */
export function planWorkflow(params: PlanParams): WorkflowPlan {
  const { graph, answers } = params
  const { models, questions } = planParts(params)

  const usable = models.filter(isUsable)

  const defaults = usable.map((model) => {
    return model.id
  })

  if (models.length > 1) {
    questions.unshift({
      id: 'models',
      kind: 'models',
      model: '',
      text: 'Which parts should become models?',
      options: usable.map((model) => {
        return { value: model.id, label: model.name }
      }),
      isMulti: true,
      defaults,
    })
  }

  const chosen = answers.models ?? defaults

  for (const model of models) {
    model.isSelected = isNil(model.blocked) && (models.length === 1 || chosen.includes(model.id))
  }

  blockSharedInputs(models)

  const selected = new Set(
    models
      .filter((model) => {
        return model.isSelected
      })
      .map((model) => {
        return model.id
      }),
  )

  return {
    models,
    warnings: appModeWarnings(graph),
    questions: questions.filter((question) => {
      return isEmpty(question.model) || selected.has(question.model)
    }),
  }
}

interface PlannedParts {
  models: ModelPlan[]
  questions: Question[]
}

function isUsable(model: ModelPlan): boolean {
  return isNil(model.blocked)
}

/** Previews only count when no save node leads to something the app can use. */
function planParts(params: PlanParams): PlannedParts {
  const read = (kind: 'savers' | 'all'): PlannedParts => {
    const questions: Question[] = []

    const models = findPipelines(params.graph, kind).map((cluster) => {
      return planModel({ ...params, cluster, questions })
    })

    return { models, questions }
  }

  const savers = read('savers')

  if (savers.models.some(isUsable)) {
    return savers
  }

  const all = read('all')

  if (all.models.some(isUsable)) {
    return all
  }

  return savers
}

function planModel(params: PlanModelParams): ModelPlan {
  const { graph, cluster, fileName } = params
  const first = cluster.outputs[0]

  if (isNil(first)) {
    throw new Error('A pipeline needs at least one output node')
  }

  const group = mainGroup(graph, first)
  const id = `m${first.key.replaceAll(':', '-')}`
  const context: ModelContext = { ...params, id, output: first, notes: [] }
  const output = chooseOutput(context)

  context.output = output
  const modes = chooseModes(context, group)
  const closure = closureOf({ graph, modes, start: output })
  const bundle = chooseBundle(context)
  const kind = (bundle ?? output.facts.output)?.kind === 'video' ? 'video' : 'image'
  const nodes = [...closure.nodes.values()]

  const plan: ModelPlan = {
    id,
    name: partName(fileName, group),
    kind,
    output,
    bundle,
    isUtility: !nodes.some((flat) => {
      return flat.facts.isSampler
    }),
    isSelected: false,
    role: 'generate',
    blocked: null,
    modes,
    closure,
    prompts: [],
    negative: null,
    media: [],
    splitters: nodes.filter((flat) => {
      return flat.node.type === REFERENCE_SPLITTER
    }),
    width: [],
    height: [],
    size: null,
    length: null,
    duration: NO_CONTROL,
    fpsTargets: [],
    fps: DEFAULT_FPS,
    seeds: [],
    notes: context.notes,
  }

  plan.blocked = blockedReason(plan, closure)

  if (!isNil(plan.blocked)) {
    return plan
  }

  // Media first: leaving a file out can remove steps, and prompts are only read from what is left.
  planMedia(context, plan)
  numberPictures(plan)
  planPrompt(context, plan)
  planSize(context, plan)
  planSeeds(context, plan)
  plan.role = toolRole(plan)
  notePaidNodes(plan)
  noteChangedNodes(plan)
  noteFixedModel(plan)

  const hasInput = ![plan.media, plan.splitters, plan.prompts].every(isEmpty)

  if (plan.isUtility && !hasInput) {
    plan.blocked = 'No input or generator node was found in this part.'
  }

  return plan
}

/** The author's own title for this part, else the file name. */
function partName(fileName: string, group: WorkflowGroup | null): string {
  const title = group?.title

  if (isNil(title) || isEmpty(title)) {
    return tidyName(fileName)
  }

  return tidyName(title)
}

/** The app shows models as free unless the owner sets a price, so say when that is not known. */
function notePaidNodes(plan: ModelPlan): void {
  const paid = [...plan.closure.nodes.values()].find((flat) => {
    return flat.facts.isPaid
  })

  if (!isNil(paid)) {
    plan.notes.push(
      `${nodeLabel(paid.node)} is a paid service. Set the price per run on the UPAI Model node, the app shows it as free until then.`,
    )
  }
}

/** The saved wires are kept, but this ComfyUI describes the node in another way. */
function noteChangedNodes(plan: ModelPlan): void {
  const labels = [...plan.closure.nodes.values()]
    .filter((flat) => {
      return flat.facts.isChanged
    })
    .map((flat) => {
      return nodeLabel(flat.node)
    })

  if (!isEmpty(labels)) {
    plan.notes.push(
      `This ComfyUI has another version of ${uniq(labels).join(', ')}. Check its connections in the copy.`,
    )
  }
}

/** Some workflows are finished as they are. Say so before one becomes a model. */
function noteFixedModel(plan: ModelPlan): void {
  if (![plan.media, plan.splitters, plan.prompts].every(isEmpty)) {
    return
  }

  if (isEmpty(plan.seeds) && isNil(plan.size) && isNil(plan.length)) {
    plan.notes.push('The app cannot change anything in this part, so every run is the same.')
  } else {
    plan.notes.push(
      'No prompt or file was found, so the app only changes the seed, size or length.',
    )
  }
}

/** Everything in the workflow that one model takes over. */
function claimsOf(model: ModelPlan): string[] {
  const boxes = [
    ...model.prompts,
    ...model.width,
    ...model.height,
    ...model.seeds,
    ...[model.negative, model.length?.target].filter((target) => {
      return !isNil(target)
    }),
  ]

  const files = [
    ...model.media,
    ...model.splitters.map((flat) => {
      return { flat }
    }),
  ]

  return [
    ...boxes.map(targetKey),
    ...files.map((item) => {
      return item.flat.key
    }),
  ]
}

/** One box can only be driven by one model, so a second model with the same box is left out. */
function blockSharedInputs(models: ModelPlan[]): void {
  const owners = new Map<string, ModelPlan>()

  for (const model of models) {
    if (!model.isSelected) {
      continue
    }

    const claims = claimsOf(model)

    const [owner] = claims.flatMap((key) => {
      return owners.get(key) ?? []
    })

    if (isNil(owner)) {
      for (const key of claims) {
        owners.set(key, model)
      }
    } else {
      model.isSelected = false
      model.blocked = `It shares an input with "${owner.name}". Untick that one to convert this part.`
    }
  }
}
