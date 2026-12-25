import { isNil } from 'lodash-es'

import { type FlatGraph, type FlatNode, type Scope } from './flat-graph'
import { NO_FACTS } from './node-facts'
import { saveGraph } from './save-graph'
import { type Target } from './trace'
import {
  MODE_ON,
  SUBGRAPH_INPUT_ID,
  SUBGRAPH_OUTPUT_ID,
  type WorkflowInput,
  type WorkflowLink,
  type WorkflowNode,
} from './workflow'

/** An output on some canvas that a new link can start from. */
export interface Origin {
  scope: Scope
  id: number
  slot: number
  type: string
}

export interface NewPort {
  name: string
  type: string

  /** Set for values that also have a box on the node. */
  isWidget?: boolean
}

/** Where a new link ends. */
interface PortPlace extends NewPort {
  flat: FlatNode
}

interface ReplaceParams {
  flat: FlatNode
  slot: number
  from: Origin | null
}

interface LocalOrigin {
  id: number
  slot: number
}

interface AddNodeParams {
  scope: Scope
  type: string
  title?: string
  inputs: NewPort[]
  outputs: NewPort[]
  widgets: unknown[]
  pos: [number, number]
  size: [number, number]
}

/** `Math.max(...ids)` fails on very long lists. */
function highest(start: number, ids: Iterable<number>): number {
  let result = start

  for (const id of ids) {
    result = Math.max(result, id)
  }

  return result
}

/** Edits a private copy of a workflow. Links live in the scopes until `finish` writes them back. */
export class GraphEditor {
  private readonly graph: FlatGraph
  private readonly newId: () => string
  private lastNodeId: number
  private lastLinkId: number

  constructor(graph: FlatGraph, newId: () => string) {
    this.graph = graph
    this.newId = newId
    let nodeId = 0
    let linkId = 0

    for (const scope of graph.scopes.values()) {
      nodeId = highest(nodeId, scope.nodes.keys())
      linkId = highest(linkId, scope.links.keys())
    }

    this.lastNodeId = nodeId
    this.lastLinkId = linkId
  }

  addNode(params: AddNodeParams): FlatNode {
    const { scope, type, title, inputs, outputs, widgets, pos, size } = params

    this.lastNodeId += 1

    const node: WorkflowNode = {
      id: this.lastNodeId,
      type,
      pos,
      size,
      flags: {},
      order: 0,
      mode: MODE_ON,
      inputs: inputs.map((port) => {
        const input: WorkflowInput = { name: port.name, type: port.type, link: null }

        if (port.isWidget === true) {
          input.widget = { name: port.name }
        }

        return input
      }),
      outputs: outputs.map((port) => {
        return { name: port.name, type: port.type, links: [] }
      }),
      properties: { 'Node name for S&R': type },
      widgets_values: widgets,
    }

    if (!isNil(title)) {
      node.title = title
    }

    scope.nodes.set(node.id, node)

    if (isNil(scope.subgraph)) {
      this.graph.workflow.nodes.push(node)
    } else {
      scope.subgraph.nodes.push(node)
    }

    const key = [scope.path, String(node.id)].filter(Boolean).join(':')
    const flat: FlatNode = { key, node, scope, facts: NO_FACTS }

    this.graph.nodes.set(key, flat)

    return flat
  }

  originOf(flat: FlatNode, slot: number): Origin {
    return {
      scope: flat.scope,
      id: flat.node.id,
      slot,
      type: String(flat.node.outputs?.[slot]?.type ?? '*'),
    }
  }

  /** What an input is wired to on its own canvas, or null. */
  rawOrigin(flat: FlatNode, name: string): Origin | null {
    const input = flat.node.inputs?.find((item) => {
      return item.name === name
    })

    const link = flat.scope.links.get(input?.link ?? -1)

    if (isNil(link)) {
      return null
    }

    return { scope: flat.scope, id: link.originId, slot: link.originSlot, type: link.type }
  }

  /** Wires an origin into an input, through subgraph borders when needed. */
  connect(from: Origin, to: PortPlace): void {
    const { flat, ...port } = to
    const local = this.bringInto(from, flat.scope)
    const inputs = (flat.node.inputs ??= [])

    let index = inputs.findIndex((input) => {
      return input.name === port.name
    })

    if (index < 0) {
      const input: WorkflowInput = { name: port.name, type: port.type, link: null }

      if (port.isWidget === true) {
        input.widget = { name: port.name }
      }

      index = inputs.push(input) - 1
    }

    const input = inputs[index]

    if (isNil(input)) {
      return
    }

    if (!isNil(input.link)) {
      flat.scope.links.delete(input.link)
    }

    input.link = this.addLink(flat.scope, {
      originId: local.id,
      originSlot: local.slot,
      targetId: flat.node.id,
      targetSlot: index,
      type: from.type,
    })
  }

  /** Points every link that leaves one output at a new origin. A null origin removes them. */
  replaceOutput(params: ReplaceParams): number {
    const { flat, slot, from } = params

    const links = [...flat.scope.links.values()].filter((link) => {
      return link.originId === flat.node.id && link.originSlot === slot
    })

    for (const link of links) {
      const outer = flat.scope.instance

      const isPassThrough =
        !isNil(from) && link.targetId === SUBGRAPH_OUTPUT_ID && from.scope.path !== flat.scope.path

      if (isNil(from)) {
        flat.scope.links.delete(link.id)
      } else if (isPassThrough && !isNil(outer)) {
        // ComfyUI cannot follow a value that goes straight through a subgraph, so wire it outside.
        flat.scope.links.delete(link.id)
        this.replaceOutput({ flat: outer, slot: link.targetSlot, from })
      } else {
        const local = this.bringInto(from, flat.scope)

        link.originId = local.id
        link.originSlot = local.slot
        link.type = from.type
      }
    }

    return links.length
  }

  /** Lets the app drive one box, whether or not something is linked to it. */
  drive(target: Target, from: Origin): void {
    if (target.how === 'output') {
      this.replaceOutput({ flat: target.flat, slot: target.slot, from })

      return
    }

    this.connect(from, { flat: target.flat, name: target.field, type: from.type, isWidget: true })
  }

  private addLink(scope: Scope, link: Omit<WorkflowLink, 'id'>): number {
    this.lastLinkId += 1
    scope.links.set(this.lastLinkId, { ...link, id: this.lastLinkId })

    return this.lastLinkId
  }

  private readonly ports = new Map<string, number>()

  /** Makes an outer origin usable inside a subgraph by adding one input to each border. */
  private bringInto(from: Origin, scope: Scope): LocalOrigin {
    if (from.scope.path === scope.path) {
      return { id: from.id, slot: from.slot }
    }

    const { subgraph, instance } = scope

    if (isNil(subgraph) || isNil(instance)) {
      throw new Error('A value inside a subgraph cannot be used outside it')
    }

    const memo = `${scope.path}|${from.scope.path}|${String(from.id)}|${String(from.slot)}`
    const known = this.ports.get(memo)

    if (!isNil(known)) {
      return { id: SUBGRAPH_INPUT_ID, slot: known }
    }

    const name = `upai_${String(from.id)}_${String(from.slot)}`
    const list = (subgraph.inputs ??= [])
    const slot = list.push({ id: this.newId(), name, type: from.type, linkIds: [] }) - 1

    this.ports.set(memo, slot)
    this.connect(from, { flat: instance, name, type: from.type })

    return { id: SUBGRAPH_INPUT_ID, slot }
  }

  /** Writes links and counters back into the workflow, so ComfyUI opens it without repairs. */
  finish(): void {
    saveGraph(this.graph, { lastNodeId: this.lastNodeId, lastLinkId: this.lastLinkId })
  }
}
