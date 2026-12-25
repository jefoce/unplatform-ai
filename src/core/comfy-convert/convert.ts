import { isEmpty, isNil } from 'lodash-es'

import { COMFY_WORKFLOW_MAX_BYTES } from '../constants'
import { applyModel } from './apply-model'
import { countUpaiPairs, outputProblem } from './check-output'
import { uniqueId } from './copy-name'
import { type ConvertedModel, describe } from './describe'
import { GraphEditor } from './edit'
import { wireEverywhere } from './everywhere'
import { buildFlatGraph, type FlatGraph } from './flat-graph'
import { expansionProblem } from './limits'
import { noResultReason } from './no-result'
import { type ObjectInfo } from './node-facts'
import { planWorkflow } from './plan'
import { type Answers, type ModelPlan, type Question } from './plan-types'
import {
  MODE_MUTED,
  MODE_ON,
  type ParsedError,
  parseWorkflow,
  TOO_LARGE,
  type Workflow,
} from './workflow'

export interface ConvertParams {
  answers?: Answers

  /** File name without `.json`. */
  fileName: string

  /** `/object_info` of the ComfyUI that will run the copy. */
  objectInfo?: ObjectInfo
  newId: () => string

  /** The saved file as text. The file itself is never written. */
  text: string
}

interface InvalidResult {
  status: 'invalid'
  error: string
}

interface AlreadyResult {
  status: 'already'
  models: number
}

interface NothingResult {
  models: ConvertedModel[]
  questions: Question[]
  warnings: string[]

  /** Nothing can be created from these answers. The models say why. */
  status: 'nothing'
}

interface ConvertedResult {
  workflow: Workflow
  models: ConvertedModel[]
  questions: Question[]
  warnings: string[]

  /** Every selected model is connected from its inputs to its result. */
  status: 'converted'
}

export type ConvertResult = InvalidResult | AlreadyResult | NothingResult | ConvertedResult

const LOOSE_NODES =
  'This workflow already has Unplatform nodes, but they are not connected. Connect or remove them, then try again.'

export interface ConvertFileParams extends Omit<ConvertParams, 'text'> {
  file: Blob
}

/**
 * Converts a file from disk or a file picker. Its size is checked before any of it is read.
 * For a workflow that comes over HTTP, read the body with `readCappedBody` and this same limit.
 */
export async function convertWorkflowFile(params: ConvertFileParams): Promise<ConvertResult> {
  const { file, ...rest } = params

  if (file.size > COMFY_WORKFLOW_MAX_BYTES) {
    return { status: 'invalid', error: TOO_LARGE }
  }

  return convertWorkflow({ ...rest, text: await file.text() })
}

interface ReadyOk {
  ok: true
  workflow: Workflow
  warnings: string[]
}

type ReadyWorkflow = ReadyOk | ParsedError

/** Reads the file and makes every connection in it visible. */
function readyWorkflow(text: string, objectInfo: ObjectInfo): ReadyWorkflow {
  const parsed = parseWorkflow(text)

  if (!parsed.ok) {
    return parsed
  }

  const tooLarge = expansionProblem(parsed.workflow)

  if (!isNil(tooLarge)) {
    return { ok: false, error: tooLarge }
  }

  const { error, warnings } = wireEverywhere(parsed.workflow, objectInfo)

  if (!isNil(error)) {
    return { ok: false, error }
  }

  return { ...parsed, warnings }
}

/** Copies a workflow and adds the nodes that let the app run it. */
export function convertWorkflow(params: ConvertParams): ConvertResult {
  const { fileName, answers = {}, objectInfo = {}, newId } = params
  const parsed = readyWorkflow(params.text, objectInfo)

  if (!parsed.ok) {
    return { status: 'invalid', error: parsed.error }
  }

  const graph = buildFlatGraph({ workflow: parsed.workflow, objectInfo, newId })
  const pairs = countUpaiPairs(graph)

  if (pairs.complete > 0) {
    return { status: 'already', models: pairs.complete }
  }

  if (pairs.nodes > 0) {
    return { status: 'invalid', error: LOOSE_NODES }
  }

  const plan = planWorkflow({ graph, fileName, answers })
  const { models, questions } = plan

  if (isEmpty(models)) {
    return { status: 'invalid', error: noResultReason(graph, objectInfo) }
  }

  const names = uniqueNames(models)

  applyPlan({ graph, models, names, newId })

  const summary = {
    questions,
    warnings: [...parsed.warnings, ...plan.warnings],
    models: models.map((model) => {
      return describe(model, names.get(model.id) ?? model.name)
    }),
  }

  const isComplete = models.every((model) => {
    return !model.isSelected || isNil(model.blocked)
  })

  const hasModel = models.some((model) => {
    return model.isSelected
  })

  if (!isComplete || !hasModel) {
    return { status: 'nothing', ...summary }
  }

  return { status: 'converted', workflow: graph.workflow, ...summary }
}

interface ApplyPlanParams {
  graph: FlatGraph
  models: ModelPlan[]
  names: ReadonlyMap<string, string>
  newId: () => string
}

/** Writes the selected models into the copy, then checks each one the way the pack will. */
function applyPlan(params: ApplyPlanParams): void {
  const { graph, models, names, newId } = params
  const editor = new GraphEditor(graph, newId)
  const taken = new Set<string>()

  const selected = models.filter((model) => {
    return model.isSelected
  })

  // Modes first, for all models, so one model never switches off a node another one needs.
  for (const model of models) {
    if (!model.isSelected) {
      model.output.node.mode = MODE_MUTED
    }
  }

  applyModes(graph, selected)

  const ends = selected.map((model, index) => {
    const name = names.get(model.id) ?? model.name
    const modelId = uniqueId(name, taken)

    taken.add(modelId)

    return { model, end: applyModel({ graph, editor, model, name, modelId, index }) }
  })

  editor.finish()

  for (const { model, end } of ends) {
    if (isNil(end)) {
      model.blocked = 'The result could not be connected.'
    } else {
      model.blocked = outputProblem(graph, end)
    }
  }
}

function uniqueNames(models: ModelPlan[]): Map<string, string> {
  const seen = new Map<string, number>()

  return new Map(
    models.map((model) => {
      const count = (seen.get(model.name) ?? 0) + 1

      seen.set(model.name, count)
      let name = model.name

      if (count > 1) {
        name = `${model.name} ${String(count)}`
      }

      return [model.id, name]
    }),
  )
}

/** Switches on what the selected models use and keeps their dropped steps off. */
function applyModes(graph: FlatGraph, models: ModelPlan[]): void {
  const dropped = models.flatMap((model) => {
    return [...model.modes].filter(([, mode]) => {
      return mode !== MODE_ON
    })
  })

  const running = models.flatMap((model) => {
    return [...model.closure.touched].map((key): [string, number] => {
      return [key, MODE_ON]
    })
  })

  // Running wins: a step one model drops can be needed by another.
  for (const [key, mode] of new Map([...dropped, ...running])) {
    const flat = graph.nodes.get(key)

    if (!isNil(flat)) {
      flat.node.mode = mode
    }
  }
}
