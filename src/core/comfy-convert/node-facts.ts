import { isEmpty, isNil } from 'lodash-es'

import { isRecord } from '../guards'
import { loaderFacts, outputFacts } from './file-facts'
import { type MakerFacts, makerFacts } from './maker-facts'
import { type InputSpec, readInputs, textList } from './node-inputs'
import {
  CANVAS_NODES,
  LOADER_NODES,
  type LoaderRule,
  lookup,
  OUTPUT_NODES,
  type OutputRule,
  SAMPLER_NODES,
  SEED_FIELDS,
  SIZE_NODES,
  TEXT_ENCODERS,
} from './node-table'
import { requiredSockets } from './required-sockets'
import { savedInputs, savedLoader } from './saved-info'
import { typeText, type WorkflowNode } from './workflow'

/** What one node type does, as far as the converter cares. */
export interface NodeFacts extends MakerFacts {
  output: OutputRule | null
  loader: LoaderRule | null

  /** Runs on a paid service, as ComfyUI itself reports. */
  isPaid: boolean

  /** Inputs that must be filled, or null when this ComfyUI does not know the node. */
  required: readonly string[] | null

  /** The required inputs that only a wire can fill. */
  sockets: readonly string[]

  /** This ComfyUI describes other inputs than the ones wired in the file. */
  isChanged: boolean
}

/** The answer of ComfyUI's `/object_info`. */
export type ObjectInfo = Readonly<Record<string, unknown>>

export const NO_FACTS: NodeFacts = {
  output: null,
  loader: null,
  encoder: null,
  size: null,
  timing: null,
  seed: null,
  isSampler: false,
  isPaid: false,
  textBox: null,
  required: null,
  sockets: [],
  isChanged: false,
}

function tableFacts(type: string): NodeFacts {
  return {
    ...NO_FACTS,
    output: lookup(OUTPUT_NODES, type),
    loader: lookup(LOADER_NODES, type),
    encoder: lookup(TEXT_ENCODERS, type),
    size: lookup(SIZE_NODES, type),
    seed: lookup(SEED_FIELDS, type),
    isSampler: SAMPLER_NODES.includes(type),
  }
}

/**
 * The table describes one version of a node.
 * When this ComfyUI names a field differently, its own description wins.
 */
function confirmed(known: NodeFacts, inputs: readonly InputSpec[]): NodeFacts {
  const names = new Set(
    inputs.map((input) => {
      return input.name
    }),
  )

  const keep = <T>(fact: T | null, fields: readonly (string | undefined)[]): T | null => {
    const hasAll = fields.every((field) => {
      return names.has(field ?? '')
    })

    if (hasAll) {
      return fact
    }

    return null
  }

  return {
    ...known,
    output: keep(known.output, [known.output?.media]),
    encoder: keep(known.encoder, [known.encoder?.field]),
    seed: keep(known.seed, [known.seed?.field]),
    size: keep(known.size, ['width', 'height']),
  }
}

function linkedNames(node: WorkflowNode): Set<string> {
  return new Set(
    (node.inputs ?? []).flatMap((input) => {
      if (isNil(input.link)) {
        return []
      }

      return [input.name]
    }),
  )
}

/** What the file itself says about a node this ComfyUI does not know. */
function savedFacts(node: WorkflowNode, objectInfo: ObjectInfo): NodeFacts {
  const { type } = node
  const known = tableFacts(type)
  const inputs = savedInputs(node)

  const output = (node.outputs ?? []).map((item) => {
    return typeText(item.type)
  })

  return {
    ...known,
    output:
      known.output ??
      outputFacts({ type, info: { output }, inputs, linked: linkedNames(node), objectInfo }),
    loader: known.loader ?? savedLoader(node),
    ...makerFacts(known, { type, inputs, outputs: output }),
  }
}

/** A newer version, or a pack that failed to start, can list other inputs than the node in the file. */
function isStandIn(node: WorkflowNode, inputs: readonly InputSpec[]): boolean {
  const linked = (node.inputs ?? []).filter((input) => {
    return !isNil(input.link)
  })

  const isKnown = linked.some((input) => {
    // Growing lists name their inputs `list.name`.
    return inputs.some((item) => {
      return item.name === input.name || input.name.startsWith(`${item.name}.`)
    })
  })

  return !isEmpty(linked) && !isKnown
}

/** Reads what a node does from its own description, so packs nobody listed work too. */
export function nodeFacts(node: WorkflowNode, objectInfo: ObjectInfo): NodeFacts {
  const { type } = node
  const info = objectInfo[type]
  const known = tableFacts(type)

  if (type.startsWith('UPAI') || CANVAS_NODES.includes(type)) {
    return known
  }

  if (!isRecord(info)) {
    return savedFacts(node, objectInfo)
  }

  const inputs = readInputs(info)

  // What a node costs and what it must have never depend on whether the names still match.
  const fixed = {
    isPaid: info.api_node === true,
    required: requiredNames(inputs),
    sockets: requiredSockets(inputs, objectInfo),
  }

  if (isStandIn(node, inputs)) {
    const saved = savedFacts(node, objectInfo)

    // Switches that take anything describe no inputs at all. That is no change.
    if (isEmpty(inputs)) {
      return { ...saved, isPaid: fixed.isPaid }
    }

    return { ...saved, ...fixed, isChanged: true }
  }

  const outputs = textList(info.output)
  const table = confirmed(known, inputs)

  return {
    ...fixed,
    isChanged: false,
    output:
      table.output ?? outputFacts({ type, info, inputs, linked: linkedNames(node), objectInfo }),
    loader: table.loader ?? loaderFacts(inputs, info),
    ...makerFacts(table, { type, inputs, outputs }),
  }
}

function requiredNames(inputs: readonly InputSpec[]): string[] {
  return inputs
    .filter((input) => {
      return input.isRequired && input.type !== 'COMFY_AUTOGROW_V3'
    })
    .map((input) => {
      return input.name
    })
}
