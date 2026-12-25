import { isNil } from 'lodash-es'

import {
  COMFY_WORKFLOW_MAX_DEPTH,
  COMFY_WORKFLOW_MAX_NODES,
  COMFY_WORKFLOW_MAX_WIRING,
} from '../constants'
import type { SavedLink, Workflow, WorkflowNode } from './workflow'

/** What a workflow may hold after every placed subgraph is counted on its own. */
export interface Budget {
  nodes: number

  /** Inputs, outputs and links together. */
  wiring: number
}

const BUDGET: Budget = { nodes: COMFY_WORKFLOW_MAX_NODES, wiring: COMFY_WORKFLOW_MAX_WIRING }

/** What one canvas holds, with every placed subgraph counted on its own, and levels of subgraphs. */
interface Extent extends Budget {
  depth: number
}

const NOTHING: Extent = { nodes: 0, wiring: 0, depth: 0 }

interface CanvasSize {
  nodes: readonly WorkflowNode[]
  links?: readonly SavedLink[] | null | undefined
}

function ownWiring(canvas: CanvasSize): number {
  let count = canvas.links?.length ?? 0

  for (const node of canvas.nodes) {
    count += (node.inputs?.length ?? 0) + (node.outputs?.length ?? 0)
  }

  return count
}

const TOO_DEEP = 'A subgraph in this workflow contains itself, or subgraphs are nested too deeply.'
const TOO_LARGE = 'This workflow is too large to convert.'

/**
 * Refuses a workflow that would grow without end or beyond any real use.
 * Runs before anything is copied. Returns the reason, or null when the file is fine.
 */
export function expansionProblem(workflow: Workflow, budget: Budget = BUDGET): string | null {
  const definitions = new Map(
    (workflow.definitions?.subgraphs ?? []).map((item) => {
      return [item.id, item]
    }),
  )

  const known = new Map<string, Extent>()
  const open = new Set<string>()

  /** Null means endless or too deep. Results are kept, so repeated subgraphs cost nothing. */
  const extentOf = (canvas: CanvasSize): Extent | null => {
    const total: Extent = { nodes: canvas.nodes.length, wiring: ownWiring(canvas), depth: 0 }

    for (const node of canvas.nodes) {
      const inner = definitionExtent(node.type)

      if (isNil(inner)) {
        return null
      }

      total.nodes += inner.nodes
      total.wiring += inner.wiring
      total.depth = Math.max(total.depth, inner.depth)
    }

    return total
  }

  const definitionExtent = (type: string): Extent | null => {
    const definition = definitions.get(type)
    const done = known.get(type)

    if (isNil(definition)) {
      return NOTHING
    }

    if (!isNil(done)) {
      return done
    }

    if (open.has(type) || open.size >= COMFY_WORKFLOW_MAX_DEPTH) {
      return null
    }

    open.add(type)
    const inner = extentOf(definition)

    open.delete(type)

    if (isNil(inner)) {
      return null
    }

    const extent = { ...inner, depth: inner.depth + 1 }

    known.set(type, extent)

    return extent
  }

  const whole = extentOf(workflow)

  if (isNil(whole) || whole.depth > COMFY_WORKFLOW_MAX_DEPTH) {
    return TOO_DEEP
  }

  if (whole.nodes > budget.nodes || whole.wiring > budget.wiring) {
    return TOO_LARGE
  }

  return null
}
