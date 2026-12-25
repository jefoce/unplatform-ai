import { isEmpty, isNil } from 'lodash-es'

import type { FlatNode, FlatSource } from './flat-graph'
import { TEXT_BUILDERS, TEXT_SOURCES } from './node-table'
import { type Filler, fillerOf, inputNamed, type Target, type TraceContext } from './trace'
import { contextSteps, isContextNode } from './trace-context'
import { walkBoxes } from './walk'
import { typeText, type WorkflowInput } from './workflow'

/** Text that is an instruction for a language model, not the user's prompt. */
const NOT_PROMPT_INPUT = /system|template|import_json|schema|pattern|^switch$/i

function carriesText(input: WorkflowInput): boolean {
  const type = typeText(input.type)

  return type.includes('STRING') || type.includes('*') || type.startsWith('COMFY_')
}

const PLAIN = /^(STRING|INT|FLOAT|BOOLEAN|COMBO|\*)$/

/** Makes text from its own boxes only. */
function isTextStart(source: FlatSource): boolean {
  const { node } = source.from
  const type = typeText(node.outputs?.[source.slot]?.type)

  const isAlone = (node.inputs ?? []).every((input) => {
    return isNil(input.link) || PLAIN.test(typeText(input.type))
  })

  return isAlone && (type === 'STRING' || type === '*')
}

/** The box a text ends in, or the inputs that feed it. */
function textSteps(context: TraceContext, source: FlatSource): readonly Filler[] {
  const { from, slot } = source
  const own: Target = { how: 'output', flat: from, slot }

  if (isContextNode(from)) {
    return contextSteps(context, source)
  }

  const next = (from.node.inputs ?? [])
    .filter((input) => {
      return carriesText(input) && !NOT_PROMPT_INPUT.test(input.name)
    })
    .map((input) => {
      return fillerOf({ context, flat: from, input, inner: own })
    })
    .filter((item) => {
      return !isNil(item)
    })

  if (TEXT_BUILDERS.includes(from.node.type)) {
    return [{ target: own }]
  }

  if (!isEmpty(next)) {
    return next
  }

  if (TEXT_SOURCES.includes(from.node.type)) {
    return [{ target: own }]
  }

  if (isNil(from.facts.textBox)) {
    // Text read from a picture or a model has to stay.
    if (!isTextStart(source)) {
      return []
    }

    // A prompt builder, wildcard list or box from an unknown pack: the app's text takes its place.
    return [{ target: own }]
  }

  return [{ target: { how: 'field', flat: from, ...from.facts.textBox } }]
}

/** Every text box that ends up in one encoder field. */
export function textTargets(context: TraceContext, encoder: FlatNode): Target[] {
  const rule = encoder.facts.encoder

  if (isNil(rule)) {
    return []
  }

  const own: Target = { how: 'field', flat: encoder, ...rule }
  const input = inputNamed(encoder, rule.field)
  const first = fillerOf({ context, flat: encoder, input, inner: own })

  if (isNil(first)) {
    return [own]
  }

  return walkBoxes({
    first,
    keyOf: (source) => {
      return `${source.from.key}#${String(source.slot)}`
    },
    visit: (source) => {
      return textSteps(context, source)
    },
  })
}
