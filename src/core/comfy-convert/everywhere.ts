import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { isRecord } from '../guards'
import { addHiddenLinks, type Canvas } from './hidden-links'
import type { ObjectInfo } from './node-facts'
import { type InputSpec, readInputs } from './node-inputs'
import {
  isTypeMatch,
  MODE_MUTED,
  MODE_ON,
  readLinks,
  typeText,
  type Workflow,
  type WorkflowInput,
  type WorkflowNode,
} from './workflow'

/** Send their inputs to every matching socket without a wire. */
const BROADCASTERS: readonly string[] = [
  'Anything Everywhere',
  'Anything Everywhere?',
  'Anything Everywhere3',
  'Prompts Everywhere',
]

/** The pack saves the wires it made up, so its matching rules never have to be repeated here. */
const ExtraSchema = z.looseObject({ ue_links: z.array(z.unknown()) })

const SAVE_AGAIN = 'Open it in ComfyUI, save it again, then try again.'
const NOT_SAVED = `This workflow uses "Anything Everywhere", but the file does not list everything it connects. ${SAVE_AGAIN}`
const CONFLICT = `"Anything Everywhere" sends two different things to one input in this file. ${SAVE_AGAIN}`
const UNUSABLE = `Some "Anything Everywhere" connections in this file point at inputs it does not list, so those keep their saved values. To use them, open the workflow in ComfyUI and save it again.`

/** Why the file cannot be used, or null. */
export interface EverywhereResult {
  error: string | null
  warnings: string[]
}

/**
 * Turns the hidden connections of "Anything Everywhere" into real wires, then switches the senders
 * off, so they cannot fill our own nodes.
 */
export function wireEverywhere(workflow: Workflow, objectInfo: ObjectInfo): EverywhereResult {
  const canvases = [workflow, ...(workflow.definitions?.subgraphs ?? [])] as Canvas[]
  const warnings = new Set<string>()
  let lastId = highestLinkId(canvases)

  const newLinkId = (): number => {
    lastId += 1

    return lastId
  }

  for (const canvas of canvases) {
    const { error, warning } = wireCanvas(canvas, { objectInfo, newLinkId })

    if (!isNil(error)) {
      return { error, warnings: [] }
    }

    if (!isNil(warning)) {
      warnings.add(warning)
    }

    for (const node of canvas.nodes) {
      stopSending(node)
    }
  }

  return { error: null, warnings: [...warnings] }
}

interface WireParams {
  objectInfo: ObjectInfo
  newLinkId: () => number
}

interface CanvasResult {
  error: string | null
  warning: string | null
}

function wireCanvas(canvas: Canvas, params: WireParams): CanvasResult {
  const { objectInfo, newLinkId } = params
  const extra = ExtraSchema.safeParse(canvas.extra).data

  if (isNil(extra)) {
    const isLost = canvas.nodes.some(isSending)
    const error = isLost ? NOT_SAVED : null

    return { error, warning: null }
  }

  const { unusable, hasConflict } = addHiddenLinks(canvas, { rows: extra.ue_links, newLinkId })

  if (hasConflict) {
    return { error: CONFLICT, warning: null }
  }

  // A full list also says what the pack left alone on purpose. An empty or damaged one does not.
  const isDoubtful = isEmpty(extra.ue_links) || unusable > 0

  if (isDoubtful && hasGap(canvas, objectInfo)) {
    return { error: NOT_SAVED, warning: null }
  }

  canvas.extra = { ...extra, ue_links: [], links_added_by_ue: [] }

  const warning = unusable > 0 ? UNUSABLE : null

  return { error: null, warning }
}

function linkedInputs(node: WorkflowNode): WorkflowInput[] {
  return (node.inputs ?? []).filter((input) => {
    return !isNil(input.link)
  })
}

function isSending(node: WorkflowNode): boolean {
  return BROADCASTERS.includes(node.type) && node.mode === MODE_ON && !isEmpty(linkedInputs(node))
}

/** True when something is sent, and a required input that could take it is still empty. */
function hasGap(canvas: Canvas, objectInfo: ObjectInfo): boolean {
  const links = new Map(
    readLinks(canvas.links).map((link) => {
      return [link.id, link]
    }),
  )

  const sent = canvas.nodes.filter(isSending).flatMap((node) => {
    return linkedInputs(node).flatMap((input) => {
      return links.get(input.link ?? 0)?.type ?? []
    })
  })

  if (isEmpty(sent)) {
    return false
  }

  return canvas.nodes.some((node) => {
    return (
      node.mode === MODE_ON &&
      !BROADCASTERS.includes(node.type) &&
      openInputs(node, { links, objectInfo }).some((input) => {
        return sent.some((type) => {
          return isTypeMatch(type, input.type)
        })
      })
    )
  })
}

interface OpenParams {
  links: ReadonlyMap<number, unknown>
  objectInfo: ObjectInfo
}

/** Sockets without a wire that have to be filled, as far as this ComfyUI can tell. */
function openInputs(node: WorkflowNode, params: OpenParams): WorkflowInput[] {
  const { links, objectInfo } = params
  const info = objectInfo[node.type]
  let known: InputSpec[] = []

  if (isRecord(info)) {
    known = readInputs(info)
  }

  return (node.inputs ?? []).filter((input) => {
    const isRequired =
      known.find((item) => {
        return item.name === input.name
      })?.isRequired ?? isEmpty(known)

    return (
      isRequired &&
      isNil(input.widget) &&
      typeText(input.type) !== '*' &&
      !links.has(input.link ?? Number.NaN)
    )
  })
}

/** Any node can be told to share its outputs. That switch sits in its properties. */
function stopSending(node: WorkflowNode): void {
  const settings = node.properties?.ue_properties

  if (BROADCASTERS.includes(node.type)) {
    node.mode = MODE_MUTED
  } else if (isRecord(settings) && settings.ue_convert === true) {
    node.properties = { ...node.properties, ue_properties: { ...settings, ue_convert: false } }
  }
}

/** The highest link id any canvas uses, also those only named by an input. */
function highestLinkId(canvases: readonly Canvas[]): number {
  let highest = 0

  for (const canvas of canvases) {
    for (const node of canvas.nodes) {
      for (const input of node.inputs ?? []) {
        highest = Math.max(highest, input.link ?? 0)
      }
    }

    for (const link of readLinks(canvas.links)) {
      highest = Math.max(highest, link.id)
    }
  }

  return highest
}
