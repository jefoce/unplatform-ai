import { isString } from 'lodash-es'

import { isRecord } from '../guards'

export interface InputSpec {
  name: string
  type: string
  isRequired: boolean
  options: Record<string, unknown>

  /** Position in the saved widget list, or -1 for a plain socket. */
  widget: number
}

export const UPLOADS = {
  image_upload: 'image',
  video_upload: 'video',
  audio_upload: 'audio',
} as const

/** Types that show a box on the node. Everything else is a socket. */
export const FIELD_TYPES: ReadonlySet<string> = new Set([
  'INT',
  'FLOAT',
  'STRING',
  'BOOLEAN',
  'COMBO',
])

export function textList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value.map((item: unknown) => {
    if (isString(item)) {
      return item
    }

    return 'COMBO'
  })
}

function recordOf(value: unknown): Record<string, unknown> {
  if (isRecord(value)) {
    return value
  }

  return {}
}

/** One input as ComfyUI lists it: a type or a list of choices, then options. */
function readSpec(spec: unknown): Pick<InputSpec, 'type' | 'options'> {
  let list: unknown[] = []

  if (Array.isArray(spec)) {
    list = spec
  }

  const [type = 'COMBO'] = textList(list)

  return { type, options: recordOf(list[1]) }
}

/** Seeds and file pickers each store one extra value. */
function widgetSlots(options: Record<string, unknown>): number {
  const hasUpload = Object.keys(UPLOADS).some((key) => {
    return options[key] === true
  })

  if (hasUpload || options.control_after_generate === true) {
    return 2
  }

  return 1
}

/** Lists the inputs in the order ComfyUI saves their values. */
export function readInputs(info: Record<string, unknown>): InputSpec[] {
  const groups = recordOf(info.input)
  let widget = 0
  let isOrderKnown = true

  return ['required', 'optional'].flatMap((section) => {
    return Object.entries(recordOf(groups[section])).map(([name, spec]) => {
      const { type, options } = readSpec(spec)
      const input = { name, type, options, isRequired: section === 'required', widget: -1 }

      if (FIELD_TYPES.has(type) && options.forceInput !== true) {
        if (isOrderKnown) {
          input.widget = widget
        }

        widget += widgetSlots(options)
      } else if (type.startsWith('COMFY_')) {
        // These grow or change with the choice made in them, so later positions are not known.
        isOrderKnown = false
      }

      return input
    })
  })
}
