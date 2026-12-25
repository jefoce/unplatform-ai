import { isEmpty, isNil, isString } from 'lodash-es'

import { isRecord } from '../guards'
import type { ObjectInfo } from './node-facts'
import { CANVAS_NODES } from './node-table'
import { MODE_ON, type Workflow, type WorkflowNode } from './workflow'

const MODEL_FILE = /\.(safetensors|sft|gguf|ckpt|pth|pt|bin|onnx)$/i

interface MissingPack {
  nodes: string[]

  /** Registry id or GitHub path saved in the workflow, or null when the file does not say. */
  pack: string | null
}

export interface MissingParts {
  packs: MissingPack[]

  /** Files this ComfyUI does not offer on the node that needs them. */
  models: string[]

  /** Files that cannot be checked, because the node is missing or does not list its files. */
  unchecked: string[]
}

interface PackEntry {
  pack: string | null
  types: Set<string>
}

/** `push(...items)` fails on very long lists, such as a large model folder. */
function pushAll(list: unknown[], items: readonly unknown[]): void {
  for (const item of items) {
    list.push(item)
  }
}

/** The model files one node type offers. */
function fileChoices(info: unknown): Set<string> {
  const choices = new Set<string>()
  const pending: unknown[] = []

  if (isRecord(info)) {
    pending.push(info.input)
  }

  while (!isEmpty(pending)) {
    const value = pending.pop()

    if (isString(value) && MODEL_FILE.test(value)) {
      choices.add(fileKey(value))
    } else if (Array.isArray(value)) {
      pushAll(pending, value as unknown[])
    } else if (isRecord(value)) {
      pushAll(pending, Object.values(value))
    }
  }

  return choices
}

/** Windows and other systems write folder separators differently. */
function fileKey(name: string): string {
  return name.replaceAll('\\', '/')
}

function modelFiles(value: unknown): string[] {
  if (isString(value) && MODEL_FILE.test(value)) {
    return [value]
  }

  if (Array.isArray(value)) {
    return value.flatMap(modelFiles)
  }

  // Lora lists store each row as an object with its own switch.
  if (isRecord(value) && value.on !== false) {
    return Object.values(value).flatMap(modelFiles)
  }

  return []
}

function packOf(node: WorkflowNode): string | null {
  const { cnr_id: registryId, aux_id: repository } = node.properties ?? {}

  const name = [registryId, repository].find((value) => {
    return isString(value) && !isEmpty(value)
  })

  if (isString(name)) {
    return name
  }

  return null
}

/** Nodes that will run. A switched-off node hides everything inside it. */
function runningNodes(workflow: Workflow): WorkflowNode[] {
  const definitions = new Map(
    (workflow.definitions?.subgraphs ?? []).map((item) => {
      return [item.id, item]
    }),
  )

  const seen = new Set<string>()
  const result: WorkflowNode[] = []
  const pending = [workflow.nodes]

  for (const nodes of pending) {
    for (const node of nodes) {
      const definition = definitions.get(node.type)

      if (node.mode !== MODE_ON || CANVAS_NODES.includes(node.type)) {
        continue
      }

      if (isNil(definition)) {
        result.push(node)
      } else if (!seen.has(definition.id)) {
        seen.add(definition.id)
        pending.push(definition.nodes)
      }
    }
  }

  return result
}

/**
 * Names the node packs and model files a converted workflow needs and this ComfyUI does not have.
 * Only looks at nodes that will run, so a switched-off part never asks for its files.
 */
export function findMissing(workflow: Workflow, objectInfo: ObjectInfo): MissingParts {
  const packs = new Map<string, PackEntry>()
  const models = new Set<string>()
  const unchecked = new Set<string>()

  for (const node of runningNodes(workflow)) {
    const info = objectInfo[node.type]
    const choices = fileChoices(info)

    if (isNil(info)) {
      const pack = packOf(node)
      const key = pack?.toLowerCase() ?? ''
      const entry = packs.get(key) ?? { pack, types: new Set<string>() }

      entry.types.add(node.type)
      packs.set(key, entry)
    }

    for (const file of modelFiles(node.widgets_values)) {
      if (choices.size === 0) {
        unchecked.add(file)
      } else if (!choices.has(fileKey(file))) {
        models.add(file)
      }
    }
  }

  return {
    packs: [...packs.values()].map(({ pack, types }) => {
      return { pack, nodes: [...types].toSorted() }
    }),
    models: [...models].toSorted(),
    unchecked: [...unchecked].toSorted(),
  }
}
