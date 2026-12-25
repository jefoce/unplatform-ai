import { isEmpty, isNil } from 'lodash-es'

import { type Closure, closureOf } from './closure'
import { type FlatGraph, type FlatNode, MAX_HOPS, type ModeOverrides } from './flat-graph'
import { BRANCH_SWITCH, FIRST_INPUT_SWITCHES } from './node-table'
import { MODE_MUTED, type WorkflowInput } from './workflow'

const OPTIONAL_INPUT =
  /^(any_\d+|optional_|audio$|mask$|import_json$|bboxes$|image_?([2-9]|1\d)$|images\.|ref_|source_image$|clip_vision)/

interface InputOf {
  flat: FlatNode
  input: WorkflowInput
}

/** True when the node still runs without this input. */
function isOptionalInput(params: InputOf): boolean {
  const { flat, input } = params
  const { node } = flat

  if (!isNil(input.widget) || FIRST_INPUT_SWITCHES.includes(node.type)) {
    return true
  }

  if (node.type === BRANCH_SWITCH) {
    return false
  }

  const required = flat.facts.required

  // A changed node names its inputs in another way than the file, so its list says nothing here.
  if (!isNil(required) && !flat.facts.isChanged) {
    return !required.includes(input.name)
  }

  return OPTIONAL_INPUT.test(input.name)
}

function hasSampler(closure: Closure): boolean {
  return [...closure.nodes.values()].some((flat) => {
    return flat.facts.isSampler
  })
}

interface CutParams {
  graph: FlatGraph
  modes: ModeOverrides
  start: FlatNode

  /** Nodes to switch off, with the mode to use. */
  off: ReadonlyMap<string, number>
}

/**
 * Switches nodes off and mutes whatever cannot run without them.
 * Returns null when the output itself would stop working.
 */
export function cutNodes(params: CutParams): Map<string, number> | null {
  const { graph, start, off } = params
  const before = closureOf({ graph, modes: params.modes, start })
  const modes = new Map([...params.modes, ...off])

  const filled = new Set(
    before.edges.map((edge) => {
      return `${edge.to.key}/${edge.input.name}`
    }),
  )

  for (let round = 0; round < MAX_HOPS; round += 1) {
    const after = closureOf({ graph, modes, start })

    const linked = new Set(
      after.edges.map((edge) => {
        return `${edge.to.key}/${edge.input.name}`
      }),
    )

    const broken = [...after.nodes.values()].filter((flat) => {
      const inputs = flat.node.inputs ?? []

      const lost = inputs.filter((input) => {
        const id = `${flat.key}/${input.name}`

        return filled.has(id) && !linked.has(id)
      })

      if (isEmpty(lost)) {
        return false
      }

      const hasInputLeft = inputs.some((input) => {
        return linked.has(`${flat.key}/${input.name}`)
      })

      if (FIRST_INPUT_SWITCHES.includes(flat.node.type)) {
        return !hasInputLeft
      }

      return lost.some((input) => {
        return !isOptionalInput({ flat, input })
      })
    })

    if (isEmpty(broken)) {
      if (hasSampler(before) && !hasSampler(after)) {
        return null
      }

      return modes
    }

    for (const flat of broken) {
      if (flat.key === start.key) {
        return null
      }

      modes.set(flat.key, MODE_MUTED)
    }
  }

  return null
}
