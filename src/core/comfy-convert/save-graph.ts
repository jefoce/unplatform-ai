import { isEmpty, isNil } from 'lodash-es'

import { isRecord } from '../guards'
import type { FlatGraph, Scope } from './flat-graph'
import {
  type SavedLink,
  SUBGRAPH_INPUT_ID,
  SUBGRAPH_OUTPUT_ID,
  type WorkflowLink,
} from './workflow'

interface Counters {
  lastNodeId: number
  lastLinkId: number
}

/** Link ids per output, so every port can be filled without searching all links again. */
interface PortIndex {
  origins: Map<string, number[]>
  targets: Map<string, number[]>
}

function portKey(node: number, slot: number): string {
  return `${String(node)}#${String(slot)}`
}

function indexPorts(links: Iterable<WorkflowLink>): PortIndex {
  const index: PortIndex = { origins: new Map(), targets: new Map() }

  const add = (map: Map<string, number[]>, entry: readonly [string, number]): void => {
    const [key, id] = entry
    const list = map.get(key)

    if (isNil(list)) {
      map.set(key, [id])
    } else {
      list.push(id)
    }
  }

  for (const link of links) {
    add(index.origins, [portKey(link.originId, link.originSlot), link.id])
    add(index.targets, [portKey(link.targetId, link.targetSlot), link.id])
  }

  return index
}

/** An input can only name one link. Links it does not name are leftovers, so they are not saved. */
function dropLooseLinks(scope: Scope): void {
  for (const link of scope.links.values()) {
    const target = scope.nodes.get(link.targetId)

    const slot = (target?.inputs ?? []).findIndex((input) => {
      return input.link === link.id
    })

    if (slot >= 0) {
      link.targetSlot = slot
    } else if (link.targetId !== SUBGRAPH_OUTPUT_ID) {
      scope.links.delete(link.id)
    }
  }
}

/** Updates the link lists that nodes keep about themselves. */
function saveNodes(scope: Scope, index: PortIndex): void {
  for (const node of scope.nodes.values()) {
    for (const [slot, output] of (node.outputs ?? []).entries()) {
      output.links = index.origins.get(portKey(node.id, slot)) ?? []
    }

    for (const input of node.inputs ?? []) {
      if (!isNil(input.link) && !scope.links.has(input.link)) {
        input.link = null
      }
    }
  }
}

function linkObject(link: WorkflowLink) {
  return {
    id: link.id,
    origin_id: link.originId,
    origin_slot: link.originSlot,
    target_id: link.targetId,
    target_slot: link.targetSlot,
    type: link.type,
  }
}

function saveSubgraph(scope: Scope, params: SubgraphParams): void {
  const { index, counters } = params
  const { subgraph } = scope

  if (isNil(subgraph)) {
    return
  }

  subgraph.links = [...scope.links.values()].map(linkObject)

  for (const [slot, port] of (subgraph.outputs ?? []).entries()) {
    port.linkIds = index.targets.get(portKey(SUBGRAPH_OUTPUT_ID, slot)) ?? []
  }

  for (const [slot, port] of (subgraph.inputs ?? []).entries()) {
    port.linkIds = index.origins.get(portKey(SUBGRAPH_INPUT_ID, slot)) ?? []
  }

  if (isRecord(subgraph.state)) {
    subgraph.state = { ...subgraph.state, ...counters }
  }
}

interface SubgraphParams {
  index: PortIndex
  counters: Counters
}

/** Saved cable bends name links by id. Bends of links that are gone would confuse the editor. */
function pruneReroutes(graph: FlatGraph): void {
  const { extra } = graph.workflow
  const { links } = graph.root

  const isAlive = (id: unknown): boolean => {
    return links.has(Number(id))
  }

  if (isNil(extra)) {
    return
  }

  if (Array.isArray(extra.linkExtensions)) {
    extra.linkExtensions = extra.linkExtensions.filter((item: unknown) => {
      return isRecord(item) && isAlive(item.id)
    })
  }

  if (Array.isArray(extra.reroutes)) {
    extra.reroutes = extra.reroutes.flatMap((item: unknown) => {
      if (!isRecord(item) || !Array.isArray(item.linkIds)) {
        return []
      }

      const linkIds = item.linkIds.filter(isAlive)

      if (isEmpty(linkIds)) {
        return []
      }

      return [{ ...item, linkIds }]
    })
  }
}

/** Writes the edited links back into the saved format. */
export function saveGraph(graph: FlatGraph, counters: Counters): void {
  const { workflow, root } = graph

  for (const scope of graph.scopes.values()) {
    dropLooseLinks(scope)

    const index = indexPorts(scope.links.values())

    saveNodes(scope, index)
    saveSubgraph(scope, { index, counters })
  }

  // The newer layout drops links written as plain lists, and keeps its counters in `state`.
  if (isRecord(workflow.state)) {
    workflow.links = [...root.links.values()].map(linkObject)
    workflow.state = { ...workflow.state, ...counters }
  } else {
    workflow.links = [...root.links.values()].map((link): SavedLink => {
      return [link.id, link.originId, link.originSlot, link.targetId, link.targetSlot, link.type]
    })

    workflow.last_node_id = counters.lastNodeId
    workflow.last_link_id = counters.lastLinkId
  }

  pruneReroutes(graph)
}
