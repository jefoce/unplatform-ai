import { isNil } from 'lodash-es'

import { isRecord } from '../guards'
import { FIELD_TYPES, type InputSpec, textList } from './node-inputs'

const knownOutputs = new WeakMap<object, ReadonlySet<string>>()

/** Every type some node of this ComfyUI gives out. Read once, the list has over a thousand nodes. */
function outputTypes(objectInfo: Readonly<Record<string, unknown>>): ReadonlySet<string> {
  const known = knownOutputs.get(objectInfo)

  if (!isNil(known)) {
    return known
  }

  const types = new Set(
    Object.values(objectInfo).flatMap((info) => {
      if (!isRecord(info)) {
        return []
      }

      return textList(info.output)
    }),
  )

  knownOutputs.set(objectInfo, types)

  return types
}

/** ComfyUI's own types that never have a box. They need a wire even when nothing here gives them out. */
const WIRE_ONLY: ReadonlySet<string> = new Set([
  'IMAGE',
  'MASK',
  'VIDEO',
  'AUDIO',
  'LATENT',
  'CONDITIONING',
  'MODEL',
  'CLIP',
  'VAE',
  'CLIP_VISION',
  'CLIP_VISION_OUTPUT',
  'CONTROL_NET',
  'STYLE_MODEL',
  'UPSCALE_MODEL',
  'NOISE',
  'GUIDER',
  'SAMPLER',
  'SIGMAS',
])

/** A value the node keeps itself, like a crop box or a color. Its type can also be an output. */
function isBox(input: InputSpec): boolean {
  const { type, options } = input

  return (
    FIELD_TYPES.has(type) ||
    options.socketless === true ||
    'default' in options ||
    'widgetType' in options
  )
}

/**
 * Inputs that only a wire can fill, even when the saved file does not list them.
 * Any other type no node gives out belongs to a custom box, for example a webcam picture.
 */
export function requiredSockets(
  inputs: readonly InputSpec[],
  objectInfo: Readonly<Record<string, unknown>>,
): string[] {
  const outputs = outputTypes(objectInfo)

  return inputs
    .filter((input) => {
      if (!input.isRequired) {
        return false
      }

      if (input.options.forceInput === true) {
        return true
      }

      const isWired = input.type.split(',').some((type) => {
        return type === '*' || WIRE_ONLY.has(type) || outputs.has(type)
      })

      return isWired && !isBox(input)
    })
    .map((input) => {
      return input.name
    })
}
