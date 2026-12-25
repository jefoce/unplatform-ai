import { isEmpty, isNil } from 'lodash-es'

import { NO_FACTS, type NodeFacts, nodeFacts, type ObjectInfo } from './node-facts'
import { FIELD_TYPES } from './node-inputs'
import {
  MODE_ON,
  readLinks,
  SUBGRAPH_INPUT_ID,
  SUBGRAPH_OUTPUT_ID,
  type Workflow,
  type WorkflowInput,
  type WorkflowLink,
  type WorkflowNode,
  type WorkflowPort,
  type WorkflowSubgraph,
} from './workflow'

/** One canvas: the main one, or the inside of one placed subgraph. */
export interface Scope {
  nodes: Map<number, WorkflowNode>
  links: Map<number, WorkflowLink>
  subgraph: WorkflowSubgraph | null

  /** The placed node this scope belongs to. */
  instance: FlatNode | null

  /** Empty for the main canvas, else the instance ids joined with colons. */
  path: string
}

/** A node addressed the way ComfyUI addresses it when it runs, for example `12:34`. */
export interface FlatNode {
  key: string
  node: WorkflowNode
  scope: Scope
  facts: NodeFacts
}

export interface FlatSource {
  from: FlatNode
  slot: number
}

export interface FlatEdge extends FlatSource {
  to: FlatNode
  input: WorkflowInput
}

/** Mode per flat key. Wins over the saved mode. */
export type ModeOverrides = ReadonlyMap<string, number>

export interface FlatGraph {
  workflow: Workflow
  root: Scope
  scopes: Map<string, Scope>
  nodes: Map<string, FlatNode>
  setNodes: Map<string, FlatNode>
}

/** Two packs offer the same pair of nodes that name a wire and pick it up elsewhere. */
export const SET_NODES: readonly string[] = ['SetNode', 'easy setNode']

export const GET_NODES: readonly string[] = ['GetNode', 'easy getNode']

export const MAX_HOPS = 200

export function scopeKey(path: string, id: number): string {
  if (isEmpty(path)) {
    return String(id)
  }

  return `${path}:${String(id)}`
}

/** Gives every placed subgraph its own definition, so an edit never leaks into a second copy. */
function separateSubgraphs(workflow: Workflow, newId: () => string): void {
  const definitions = workflow.definitions?.subgraphs ?? []

  const byId = new Map(
    definitions.map((item) => {
      return [item.id, item]
    }),
  )

  const used = new Set<string>()

  const visit = (nodes: WorkflowNode[], depth: number): void => {
    if (depth > MAX_HOPS) {
      return
    }

    for (const node of nodes) {
      const definition = byId.get(node.type)

      if (isNil(definition)) {
        continue
      }

      let own = definition

      if (used.has(definition.id)) {
        own = { ...structuredClone(definition), id: newId() }
        definitions.push(own)
        byId.set(own.id, own)
        node.type = own.id
      }

      used.add(own.id)
      visit(own.nodes, depth + 1)
    }
  }

  visit(workflow.nodes, 0)
}

interface BuildParams {
  workflow: Workflow
  objectInfo: ObjectInfo
  newId: () => string
}

export function buildFlatGraph(params: BuildParams): FlatGraph {
  const { workflow, objectInfo, newId } = params

  const factsFor = (node: WorkflowNode): NodeFacts => {
    const { type } = node

    if (definitions.has(type)) {
      return NO_FACTS
    }

    // Two nodes of one type can be wired differently, so each one speaks for itself.
    return nodeFacts(node, objectInfo)
  }

  separateSubgraphs(workflow, newId)

  const definitions = new Map(
    (workflow.definitions?.subgraphs ?? []).map((item) => {
      return [item.id, item]
    }),
  )

  const nodes = new Map<string, FlatNode>()
  const scopes = new Map<string, Scope>()
  const setNodes = new Map<string, FlatNode>()

  const addScope = (scope: Scope): Scope => {
    scopes.set(scope.path, scope)

    for (const node of scope.nodes.values()) {
      const flat: FlatNode = {
        key: scopeKey(scope.path, node.id),
        node,
        scope,
        facts: factsFor(node),
      }

      const definition = definitions.get(node.type)

      nodes.set(flat.key, flat)

      if (SET_NODES.includes(node.type) && Array.isArray(node.widgets_values)) {
        setNodes.set(String(node.widgets_values[0]), flat)
      }

      if (!isNil(definition)) {
        listOuterFields(node, definition)

        addScope({
          path: flat.key,
          nodes: indexNodes(definition.nodes),
          links: indexLinks(borderLinks(definition)),
          subgraph: definition,
          instance: flat,
        })
      }
    }

    return scope
  }

  const root = addScope({
    path: '',
    nodes: indexNodes(workflow.nodes),
    links: indexLinks(readLinks(workflow.links)),
    subgraph: null,
    instance: null,
  })

  return { workflow, root, scopes, nodes, setNodes }
}

/** Older files leave unlinked outside fields off the placed node. ComfyUI adds them on load. */
function listOuterFields(node: WorkflowNode, subgraph: WorkflowSubgraph): void {
  const inputs = (node.inputs ??= [])

  for (const port of subgraph.inputs ?? []) {
    const isListed = inputs.some((input) => {
      return input.name === port.name
    })

    if (!isListed && FIELD_TYPES.has(String(port.type))) {
      inputs.push({ name: port.name, type: port.type, link: null, widget: { name: port.name } })
    }
  }
}

type PortList = readonly WorkflowPort[] | null | undefined

interface SlotOfLink {
  id: number
  saved: number
}

function slotOf(ports: PortList, link: SlotOfLink): number {
  const slot = (ports ?? []).findIndex((port) => {
    return port.linkIds?.includes(link.id) === true
  })

  if (slot < 0) {
    return link.saved
  }

  return slot
}

/** Slot numbers at the border can be stale. The port lists are what ComfyUI trusts. */
function borderLinks(subgraph: WorkflowSubgraph): WorkflowLink[] {
  return readLinks(subgraph.links).map((link) => {
    if (link.targetId === SUBGRAPH_OUTPUT_ID) {
      const saved = link.targetSlot

      return { ...link, targetSlot: slotOf(subgraph.outputs, { id: link.id, saved }) }
    }

    if (link.originId === SUBGRAPH_INPUT_ID) {
      const saved = link.originSlot

      return { ...link, originSlot: slotOf(subgraph.inputs, { id: link.id, saved }) }
    }

    return link
  })
}

function indexNodes(nodes: WorkflowNode[]): Map<number, WorkflowNode> {
  return new Map(
    nodes.map((node) => {
      return [node.id, node]
    }),
  )
}

function indexLinks(links: WorkflowLink[]): Map<number, WorkflowLink> {
  return new Map(
    links.map((link) => {
      return [link.id, link]
    }),
  )
}

export function modeOf(flat: FlatNode, modes: ModeOverrides): number {
  return modes.get(flat.key) ?? flat.node.mode
}

/** The instance input that fills one boundary slot. The two lists may be in a different order. */
export function instanceInput(scope: Scope, slot: number): WorkflowInput | null {
  const port = scope.subgraph?.inputs?.[slot]

  if (isNil(port) || isNil(scope.instance)) {
    return null
  }

  return (
    scope.instance.node.inputs?.find((input) => {
      return input.name === port.name
    }) ?? null
  )
}

/** Marks every node as running, which is what the group switch in these workflows does. */
export function allOn(graph: FlatGraph): Map<string, number> {
  return new Map(
    [...graph.nodes.keys()].map((key) => {
      return [key, MODE_ON]
    }),
  )
}
