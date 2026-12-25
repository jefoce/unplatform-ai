import { isNil } from 'lodash-es'

import type { FlatNode, FlatSource } from './flat-graph'
import { NUMBER_SOURCES, REFERENCE_SPLITTER } from './node-table'
import { type Filler, fillerOf, inputNamed, type Target, type TraceContext } from './trace'
import { contextSteps, isContextNode } from './trace-context'
import { walkBoxes } from './walk'
import { typeText, widgetValue, type WorkflowInput, type WorkflowNode } from './workflow'

type NumberAxis = 'width' | 'height' | 'length'

export interface NumberTrace {
  targets: Target[]

  /** True when the number is read from a picture or video the user gives. */
  isFromMedia: boolean

  /** True when a formula sits between the box and the field. */
  hasFormula: boolean
}

const OTHER_AXIS: Record<NumberAxis, RegExp> = {
  width: /height|length|frame|duration|fps/i,
  height: /width|length|frame|duration|fps/i,
  length: /width|height/i,
}

/** Output order of nodes that report a size. */
const SIZE_READERS = /^(GetImageSize|GetImageSizeAndCount|Get Image Size)/

/** These shape a picture, but none of them is a width or a height. */
const SHAPING_FIELD =
  /mega|scale|step|multiple|divisible|percent|batch|crop|pad|^(top|left|right|bottom)$/i

interface AxisContext {
  context: TraceContext
  axis: NumberAxis
}

interface TraceNumberParams extends AxisContext {
  flat: FlatNode
  field: string
  widget: number
}

/** Finds the boxes a person would edit to change one number. */
export function traceNumber(params: TraceNumberParams): NumberTrace {
  const { context, flat, field, widget } = params
  const own: Target = { how: 'field', flat, field, widget }
  const first = fillerOf({ context, flat, input: inputNamed(flat, field), inner: own })
  let isFromMedia = false
  let hasFormula = false

  if (isNil(first)) {
    return { targets: [own], isFromMedia, hasFormula }
  }

  const targets = walkBoxes({
    first,
    keyOf: ({ from, slot }) => {
      return `${from.key}#${String(slot)}`
    },
    visit: (source) => {
      isFromMedia ||= isMedia(source.from)
      hasFormula ||= /math|calculator|expression/i.test(source.from.node.type)

      return numberSteps(params, source)
    },
  })

  return { targets, isFromMedia, hasFormula }
}

function isMedia(flat: FlatNode): boolean {
  return !isNil(flat.facts.loader) || flat.node.type === REFERENCE_SPLITTER
}

/** The box a number ends in, or the inputs that shape it. */
function numberSteps(params: AxisContext, source: FlatSource): readonly Filler[] {
  const { context, axis } = params
  const { from } = source

  if (NUMBER_SOURCES.includes(from.node.type) || isNumberBox(from.node)) {
    return [boxOf(context, source)]
  }

  if (isContextNode(from)) {
    return contextSteps(context, source)
  }

  if (isMedia(from)) {
    return []
  }

  if (from.node.type === 'EmptyImage' && axis !== 'length') {
    const own: Target = { how: 'field', flat: from, field: axis, widget: IMAGE_WIDGETS[axis] }

    return [fillerOf({ context, flat: from, input: inputNamed(from, axis) }) ?? { target: own }]
  }

  return (from.node.inputs ?? [])
    .filter((input) => {
      return isNumberInput(params, { flat: from, input })
    })
    .map((input) => {
      return shapingFiller(params, { flat: from, input })
    })
}

/** A node of any pack that only holds one number and gives it out. */
function isNumberBox(node: WorkflowNode): boolean {
  const values = node.widgets_values
  const [output, second] = node.outputs ?? []

  const isAlone = (node.inputs ?? []).every((input) => {
    return isNil(input.link)
  })

  return (
    isAlone &&
    isNil(second) &&
    /^(INT|FLOAT)$/.test(typeText(output?.type)) &&
    Array.isArray(values) &&
    values.length <= 2 &&
    typeof values[0] === 'number'
  )
}

const IMAGE_WIDGETS = { width: 0, height: 1 } as const

/** A number box can itself be filled from outside its subgraph. */
function boxOf(context: TraceContext, source: FlatSource): Filler {
  const { from, slot } = source
  const outer = fillerOf({ context, flat: from, input: inputNamed(from, 'value') })

  if (!isNil(outer) && 'from' in outer) {
    return outer
  }

  // The inner box keeps its title, such as "Frame rate". Its value is the one outside.
  return { target: { how: 'output', flat: from, slot, outer: outer?.target } }
}

interface NodeInput {
  flat: FlatNode
  input: WorkflowInput
}

function isNumberInput(params: AxisContext, place: NodeInput): boolean {
  const { flat, input } = place
  const kind = typeText(input.type)
  const isPicture = kind.includes('IMAGE')
  const canMeasure = SIZE_READERS.test(flat.node.type) || params.axis !== 'length'
  const isNumber = /INT|FLOAT|\*|COMFY_/.test(kind)

  return (isNumber || (isPicture && canMeasure)) && !OTHER_AXIS[params.axis].test(input.name)
}

/** An outside "megapixels" or "steps" field shapes a picture, but it is no width or height. */
function shapingFiller(params: AxisContext, place: NodeInput): Filler {
  const { flat, input } = place
  const next = fillerOf({ context: params.context, flat, input })
  const isOuterBox = !isNil(next) && 'target' in next

  if (isOuterBox && params.axis !== 'length' && SHAPING_FIELD.test(input.name)) {
    return null
  }

  return next
}

function toNumber(value: unknown): number | null {
  const number = Number(value)

  if (isNil(value) || value === '' || !Number.isFinite(number)) {
    return null
  }

  return number
}

/** The number stored in a box right now. */
export function targetNumber(target: Target): number | null {
  const { node } = target.flat

  if (target.how === 'field') {
    const own = toNumber(widgetValue(node, { index: target.widget, name: target.field }))

    if (isNil(own) && !isNil(target.inner)) {
      return targetNumber(target.inner)
    }

    return own
  }

  if (!isNil(target.outer)) {
    const outer = targetNumber(target.outer)

    if (!isNil(outer)) {
      return outer
    }
  }

  if (node.type === 'ResolutionSelector') {
    return selectorSize(node, target.slot)
  }

  return toNumber(widgetValue(node, { index: target.slot, name: 'value' }))
}

const FALLBACK_MULTIPLE = 8

/** ResolutionSelector stores a ratio, megapixels and a multiple. */
function selectorSize(node: WorkflowNode, slot: number): number | null {
  const ratio = /(\d+):(\d+)/.exec(String(widgetValue(node, { index: 0, name: 'aspect_ratio' })))
  const pixels = Number(widgetValue(node, { index: 1, name: 'megapixels' })) * 1024 * 1024
  const saved = toNumber(widgetValue(node, { index: 2, name: 'multiple' }))
  const multiple = Math.max(1, saved ?? FALLBACK_MULTIPLE)

  if (isNil(ratio) || !Number.isFinite(pixels)) {
    return null
  }

  const shape = Number(ratio[1]) / Number(ratio[2])
  const width = Math.sqrt(pixels * shape)
  const side = [width, width / shape][slot] ?? width

  return Math.max(multiple, Math.round(side / multiple) * multiple)
}
