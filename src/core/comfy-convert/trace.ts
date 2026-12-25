import { isEmpty, isNil, isString } from 'lodash-es'

import { type FlatGraph, type FlatNode, type FlatSource, type ModeOverrides } from './flat-graph'
import { FIELD_TYPES } from './node-inputs'
import { followInput, resolveInput } from './resolve'
import { nodeLabel, widgetValue, type WorkflowInput } from './workflow'

/** A place the app can write into: a whole output, or one field that nothing is linked to. */
/** A whole output. Every link that leaves it can be driven by the app. */
interface OutputTarget {
  how: 'output'
  flat: FlatNode
  slot: number

  /** The box outside the subgraph that fills this one. */
  outer?: Target
}

/** One field that nothing is linked to. */
interface FieldTarget {
  how: 'field'
  flat: FlatNode
  field: string
  widget: number

  /** The box inside, which holds the value when the outside one has none saved. */
  inner?: Target
}

export type Target = OutputTarget | FieldTarget

export function targetKey(target: Target): string {
  if (target.how === 'output') {
    return `${target.flat.key}#${String(target.slot)}`
  }

  return `${target.flat.key}.${target.field}`
}

export interface TraceContext {
  graph: FlatGraph
  modes: ModeOverrides
}

export function inputNamed(flat: FlatNode, name: string): WorkflowInput | null {
  return (
    flat.node.inputs?.find((input) => {
      return input.name === name
    }) ?? null
  )
}

interface SourceParams extends FieldName {
  context: TraceContext
}

export function sourceOf(params: SourceParams): FlatSource | null {
  const { context, flat, name } = params
  const input = inputNamed(flat, name)

  if (isNil(input)) {
    return null
  }

  return resolveInput({ ...context, flat, input })
}

/** What fills an input: another node, a box on a subgraph, or nothing. */
export type Filler = FlatSource | BoxFiller | null

interface BoxFiller {
  target: Target
}

interface FieldName {
  flat: FlatNode
  name: string
}

/** Position of an outside field in the saved values, or -1 when the file does not store them. */
function outerWidget(graph: FlatGraph, field: FieldName): number {
  const ports = (graph.scopes.get(field.flat.key)?.subgraph?.inputs ?? []).filter((port) => {
    return FIELD_TYPES.has(String(port.type))
  })

  const values = field.flat.node.widgets_values

  if (!Array.isArray(values) || values.length !== ports.length) {
    return -1
  }

  return ports.findIndex((port) => {
    return port.name === field.name
  })
}

interface FillerParams {
  context: TraceContext
  flat: FlatNode
  input: WorkflowInput | null

  /** Box that holds the value when the outside one has none saved. */
  inner?: Target
}

export function fillerOf(params: FillerParams): Filler {
  const { context, flat, input, inner } = params

  if (isNil(input)) {
    return null
  }

  const end = followInput({ ...context, flat, input })

  if (isNil(end) || 'slot' in end) {
    return end
  }

  return {
    target: {
      how: 'field',
      flat: end.flat,
      field: end.box.name,
      widget: outerWidget(context.graph, { flat: end.flat, name: end.box.name }),
      inner,
    },
  }
}

/** The text stored in a box right now. */
export function targetText(target: Target): string {
  let value: unknown

  if (target.how === 'output') {
    value = widgetValue(target.flat.node, { index: 0, name: 'value' })
  } else {
    value = widgetValue(target.flat.node, { index: target.widget, name: target.field })
  }

  if (isString(value)) {
    return value
  }

  if (target.how === 'field' && !isNil(target.inner)) {
    return targetText(target.inner)
  }

  return ''
}

const UUID = /^[\da-f]{8}-[\da-f-]{27}$/i

function tidyField(field: string): string {
  return field.replaceAll('_', ' ')
}

export function targetLabel(target: Target): string {
  if (target.how === 'field' && UUID.test(target.flat.node.type)) {
    return `${tidyField(target.field)} on the group box #${target.flat.key}`
  }

  const label = nodeLabel(target.flat.node)

  if (isEmpty(target.flat.scope.path)) {
    return `${label} #${target.flat.key}`
  }

  return `${label} #${target.flat.key} (inside a subgraph)`
}
