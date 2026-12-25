import { isRecord } from '../guards'
import { type FlatGraph, type FlatNode } from './flat-graph'
import { type WorkflowGroup, type WorkflowNode } from './workflow'

function centerOf(node: WorkflowNode): [number, number] {
  const pos = pair(node.pos)
  const size = pair(node.size)

  return [pos[0] + size[0] / 2, pos[1] + size[1] / 2]
}

export function pair(value: unknown): [number, number] {
  if (Array.isArray(value)) {
    return [Number(value[0]), Number(value[1])]
  }

  if (isRecord(value)) {
    return [Number(value['0']), Number(value['1'])]
  }

  return [0, 0]
}

export function isInGroup(node: WorkflowNode, group: WorkflowGroup): boolean {
  const [x, y] = centerOf(node)
  const [left = 0, top = 0, width = 0, height = 0] = group.bounding

  return x >= left && x < left + width && y >= top && y < top + height
}

function groupArea(group: WorkflowGroup): number {
  return (group.bounding[2] ?? 0) * (group.bounding[3] ?? 0)
}

export function topNode(graph: FlatGraph, flat: FlatNode): WorkflowNode {
  const id = Number(flat.key.split(':')[0])

  return graph.root.nodes.get(id) ?? flat.node
}

/** The box on the canvas that frames a whole pipeline. */
export function mainGroup(graph: FlatGraph, output: FlatNode): WorkflowGroup | null {
  const node = topNode(graph, output)

  const groups = (graph.workflow.groups ?? []).filter((group) => {
    return isInGroup(node, group)
  })

  return (
    groups.toSorted((left, right) => {
      return groupArea(right) - groupArea(left)
    })[0] ?? null
  )
}

export function tidyName(text: string): string {
  const clean = text.replaceAll(/[_-]+/g, ' ').replaceAll(/\s+/g, ' ').trim().toLowerCase()

  return clean.charAt(0).toUpperCase() + clean.slice(1)
}
