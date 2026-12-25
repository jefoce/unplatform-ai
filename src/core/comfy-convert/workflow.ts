import { isEmpty, isNil, isString } from 'lodash-es'
import { z } from 'zod'

import { COMFY_WORKFLOW_MAX_BYTES } from '../constants'
import { isRecord } from '../guards'

/** Saved node modes. Muted nodes are dropped, bypassed nodes pass their input through. */
export const MODE_ON = 0

export const MODE_MUTED = 2

export const MODE_BYPASSED = 4

/** Fixed node ids of the subgraph boundary. */
export const SUBGRAPH_INPUT_ID = -10

export const SUBGRAPH_OUTPUT_ID = -20

const InputSchema = z.looseObject({
  name: z.string(),
  type: z.unknown().optional(),
  link: z.number().nullish(),
  widget: z.looseObject({ name: z.string() }).nullish(),
})

const OutputSchema = z.looseObject({
  name: z.string().nullish(),
  type: z.unknown().optional(),
  links: z.array(z.number()).nullish(),
})

const NodeSchema = z.looseObject({
  id: z.number(),
  type: z.string(),
  title: z.string().nullish(),
  mode: z.number().default(MODE_ON),
  pos: z.unknown().optional(),
  size: z.unknown().optional(),
  inputs: z.array(InputSchema).nullish(),
  outputs: z.array(OutputSchema).nullish(),
  properties: z.record(z.string(), z.unknown()).nullish(),
  widgets_values: z.unknown().optional(),
})

const LinkObjectSchema = z.looseObject({
  id: z.number(),
  origin_id: z.number(),
  origin_slot: z.number(),
  target_id: z.number(),
  target_slot: z.number(),
  type: z.unknown().optional(),
})

const LinkTupleSchema = z
  .tuple([z.number(), z.number(), z.number(), z.number(), z.number()])
  .rest(z.unknown())

const SavedLinkSchema = z.union([LinkTupleSchema, LinkObjectSchema])

/** Some files hold empty rows. ComfyUI skips them, so they must not reject the workflow. */
const RootLinksSchema = z.array(z.unknown()).transform((rows) => {
  return rows.flatMap((row) => {
    const { data } = SavedLinkSchema.safeParse(row)

    if (isNil(data)) {
      return []
    }

    return [data]
  })
})

const InnerLinksSchema = z.array(z.unknown()).transform((rows) => {
  return rows.flatMap((row) => {
    const { data } = LinkObjectSchema.safeParse(row)

    if (isNil(data)) {
      return []
    }

    return [data]
  })
})

const PortSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  type: z.unknown().optional(),
  linkIds: z.array(z.number()).nullish(),
})

const GroupSchema = z.looseObject({
  title: z.string().nullish(),
  bounding: z.array(z.number()).length(4),
})

const SubgraphSchema = z.looseObject({
  id: z.string(),
  name: z.string().nullish(),
  nodes: z.array(NodeSchema),
  links: InnerLinksSchema.nullish(),
  inputs: z.array(PortSchema).nullish(),
  outputs: z.array(PortSchema).nullish(),
})

const WorkflowSchema = z.looseObject({
  nodes: z.array(NodeSchema),
  links: RootLinksSchema.default([]),
  groups: z.array(GroupSchema).nullish(),
  definitions: z.looseObject({ subgraphs: z.array(SubgraphSchema).nullish() }).nullish(),
  extra: z.record(z.string(), z.unknown()).nullish(),
})

export type SavedLink = z.infer<typeof LinkObjectSchema> | z.infer<typeof LinkTupleSchema>

export type WorkflowPort = z.infer<typeof PortSchema>
export type WorkflowInput = z.infer<typeof InputSchema>

export type WorkflowNode = z.infer<typeof NodeSchema>

export type WorkflowGroup = z.infer<typeof GroupSchema>

export type WorkflowSubgraph = z.infer<typeof SubgraphSchema>

export type Workflow = z.infer<typeof WorkflowSchema>

export interface WorkflowLink {
  id: number
  originId: number
  originSlot: number
  targetId: number
  targetSlot: number
  type: string
}

interface ParsedOk {
  ok: true
  workflow: Workflow
}

export interface ParsedError {
  ok: false
  error: string
}

export type ParsedWorkflow = ParsedOk | ParsedError

const NOT_A_WORKFLOW =
  'This is not a saved ComfyUI workflow. Files from "Export (API)" cannot be converted, save the normal workflow instead.'

function failed(error: string): ParsedError {
  return { ok: false, error }
}

export const TOO_LARGE = 'This workflow file is larger than 20 MB.'

/** Reads the text of a saved ComfyUI workflow. Too large files are refused before parsing. */
export function parseWorkflow(text: string): ParsedWorkflow {
  if (new TextEncoder().encode(text).byteLength > COMFY_WORKFLOW_MAX_BYTES) {
    return failed(TOO_LARGE)
  }

  let value: unknown

  try {
    value = JSON.parse(text)
  } catch {
    return failed('This file is damaged. Save the workflow again in ComfyUI.')
  }

  const parsed = WorkflowSchema.safeParse(value)

  if (!parsed.success) {
    return failed(NOT_A_WORKFLOW)
  }

  if (isEmpty(parsed.data.nodes)) {
    return failed('This workflow has no nodes.')
  }

  return { ok: true, workflow: parsed.data }
}

/** Joins a type into the comma list ComfyUI uses. */
export function typeText(type: unknown): string {
  if (isString(type)) {
    return type
  }

  return '*'
}

/** True when an output of one type may feed an input of the other. */
export function isTypeMatch(from: unknown, to: unknown): boolean {
  const left = typeText(from).split(',')
  const right = typeText(to).split(',')

  if (left.includes('*') || right.includes('*')) {
    return true
  }

  return left.some((type) => {
    return right.includes(type)
  })
}

export function readLinks(raw: readonly SavedLink[] | null | undefined): WorkflowLink[] {
  return (raw ?? []).map((link) => {
    if (Array.isArray(link)) {
      return {
        id: link[0],
        originId: link[1],
        originSlot: link[2],
        targetId: link[3],
        targetSlot: link[4],
        type: typeText(link[5]),
      }
    }

    return {
      id: link.id,
      originId: link.origin_id,
      originSlot: link.origin_slot,
      targetId: link.target_id,
      targetSlot: link.target_slot,
      type: typeText(link.type),
    }
  })
}

/** Name of a node as a person sees it. */
export function nodeLabel(node: WorkflowNode): string {
  if (isNil(node.title) || isEmpty(node.title)) {
    return node.type
  }

  return node.title
}

interface WidgetPlace {
  index: number
  name: string
}

/** One widget value by position, or by name when the pack stores an object. */
export function widgetValue(node: WorkflowNode, place: WidgetPlace): unknown {
  const { index, name } = place
  const values = node.widgets_values

  if (Array.isArray(values)) {
    return values[index]
  }

  if (isRecord(values)) {
    return values[name]
  }

  return undefined
}
