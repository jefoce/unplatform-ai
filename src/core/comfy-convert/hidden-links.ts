import { isNil } from 'lodash-es'
import { z } from 'zod'

import {
  isTypeMatch,
  readLinks,
  type SavedLink,
  typeText,
  type WorkflowInput,
  type WorkflowNode,
} from './workflow'

/** One wire "Anything Everywhere" made up, as the pack saves it. */
const HiddenLinkSchema = z.looseObject({
  downstream: z.coerce.number().int(),
  downstream_slot: z.coerce.number().int(),
  upstream: z.coerce.number().int(),
  upstream_slot: z.coerce.number().int(),
})

export interface Canvas {
  nodes: WorkflowNode[]
  links?: SavedLink[] | null | undefined
  extra?: unknown
}

/** Rows that point at something the file does not have. */
export interface HiddenResult {
  unusable: number

  /** Two different senders for one input. Only ComfyUI can tell which one is right. */
  hasConflict: boolean
}

interface AddParams {
  rows: readonly unknown[]
  newLinkId: () => number
}

interface Ends {
  link: z.infer<typeof HiddenLinkSchema>
  input: WorkflowInput
  type: string
}

function areNumbers(types: readonly string[]): boolean {
  return types.every((type) => {
    return type === 'INT' || type === 'FLOAT'
  })
}

/** Both ends of a row, or null when the file no longer has them or they do not fit together. */
function endsOf(nodes: ReadonlyMap<number, WorkflowNode>, row: unknown): Ends | null {
  const link = HiddenLinkSchema.safeParse(row).data

  if (isNil(link)) {
    return null
  }

  const input = nodes.get(link.downstream)?.inputs?.[link.downstream_slot]
  const output = nodes.get(link.upstream)?.outputs?.[link.upstream_slot]

  if (isNil(input) || isNil(output)) {
    return null
  }

  const type = typeText(output.type)

  if (!isTypeMatch(type, input.type) && !areNumbers([type, typeText(input.type)])) {
    return null
  }

  return { link, input, type }
}

/** Turns the saved rows of one canvas into real wires. An input that already has a wire keeps it. */
export function addHiddenLinks(canvas: Canvas, params: AddParams): HiddenResult {
  const { rows, newLinkId } = params
  const result: HiddenResult = { unusable: 0, hasConflict: false }
  const added: SavedLink[] = []
  const origins = new Map<WorkflowInput, string>()

  const nodes = new Map(
    canvas.nodes.map((node) => {
      return [node.id, node]
    }),
  )

  // The pack leaves the ids of its temporary wires behind, so an id alone is no connection.
  const realIds = new Set(
    readLinks(canvas.links).map((link) => {
      return link.id
    }),
  )

  for (const row of rows) {
    const ends = endsOf(nodes, row)

    if (isNil(ends)) {
      result.unusable += 1
      continue
    }

    const { input, type, link } = ends
    const origin = `${String(link.upstream)}#${String(link.upstream_slot)}`
    const known = origins.get(input)

    if (!isNil(known)) {
      result.hasConflict ||= known !== origin
    } else if (!realIds.has(input.link ?? Number.NaN)) {
      input.link = newLinkId()
      origins.set(input, origin)

      added.push({
        id: input.link,
        origin_id: link.upstream,
        origin_slot: link.upstream_slot,
        target_id: link.downstream,
        target_slot: link.downstream_slot,
        type,
      })
    }
  }

  canvas.links = [...(canvas.links ?? []), ...added]

  return result
}
