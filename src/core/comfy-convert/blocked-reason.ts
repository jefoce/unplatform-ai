import { isEmpty, isNil } from 'lodash-es'

import type { Closure } from './closure'
import type { FlatNode } from './flat-graph'
import { REFERENCE_LOADER, REFERENCE_SPLITTER, TIMELINE_NODES } from './node-table'
import type { ModelPlan } from './plan-types'
import { nodeLabel } from './workflow'

/** ComfyUI unpacks these when it runs, and can lose an output on the way. Subgraphs replaced them. */
function oldGroupReason(group: FlatNode): string {
  return `${nodeLabel(group.node)} is an old group node that hides its fields. Turn it back into nodes in ComfyUI, save, then try again.`
}

/** Why a part cannot be converted at all, before any of its inputs are planned. */
export function blockedReason(plan: ModelPlan, closure: Closure): string | null {
  const nodes = [...closure.nodes.values()]

  const timeline = nodes.find((flat) => {
    return TIMELINE_NODES.includes(flat.node.type)
  })

  if (!isNil(timeline)) {
    return `${nodeLabel(timeline.node)} keeps its clips and timing in its own editor, so the app cannot fill it.`
  }

  const media = closure.edges.find((edge) => {
    return edge.from.node.type === REFERENCE_LOADER && edge.to.node.type !== REFERENCE_SPLITTER
  })

  if (!isNil(media)) {
    return `${nodeLabel(media.to.node)} reads a packed reference list the app cannot build.`
  }

  if (!isEmpty(plan.output.scope.path)) {
    return 'The full result is built by a special save node. Only previews of single steps can be read.'
  }

  if (closure.nodes.size < 2) {
    return 'Nothing is connected to the result node.'
  }

  const group = nodes.find((flat) => {
    return /^workflow[/>]/.test(flat.node.type)
  })

  if (!isNil(group)) {
    return oldGroupReason(group)
  }

  return null
}
