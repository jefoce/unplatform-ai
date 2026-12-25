import { isNil } from 'lodash-es'

import { isRecord } from '../guards'
import type { FlatGraph } from './flat-graph'

interface AppModeChoices {
  outputs: Set<string>

  /** Node keys of the boxes the author picked. */
  inputs: Set<string>
  hasBroken: boolean
}

/** Stored as a node id, or as graph:node:name with escapes. A damaged entry gives null. */
function nodeOf(entry: unknown): string | null {
  if (!Array.isArray(entry)) {
    return null
  }

  const parts = String(entry[0]).split(':')

  try {
    return decodeURIComponent(parts[1] ?? parts[0] ?? '')
  } catch {
    return null
  }
}

/** What the author chose to show in ComfyUI's App Mode. */
function readAppMode(graph: FlatGraph): AppModeChoices {
  const data = graph.workflow.extra?.linearData
  const choices: AppModeChoices = { outputs: new Set(), inputs: new Set(), hasBroken: false }

  if (!isRecord(data)) {
    return choices
  }

  if (Array.isArray(data.outputs)) {
    choices.outputs = new Set(data.outputs.map(String))
  }

  if (Array.isArray(data.inputs)) {
    for (const entry of data.inputs as unknown[]) {
      const node = nodeOf(entry)

      if (isNil(node)) {
        choices.hasBroken = true
      } else {
        choices.inputs.add(node)
      }
    }
  }

  return choices
}

export function appModeOutputs(graph: FlatGraph): Set<string> {
  return readAppMode(graph).outputs
}

export function appModeInputs(graph: FlatGraph): Set<string> {
  return readAppMode(graph).inputs
}

export function appModeWarnings(graph: FlatGraph): string[] {
  if (readAppMode(graph).hasBroken) {
    return ['Some App Mode choices in this file are damaged and were ignored.']
  }

  return []
}
