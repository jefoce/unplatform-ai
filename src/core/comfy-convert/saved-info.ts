import { isNil, isString } from 'lodash-es'

import type { InputSpec } from './node-inputs'
import { type LoaderOutput, type LoaderRule, type MediaKind } from './node-table'
import { typeText, widgetValue, type WorkflowNode } from './workflow'

const SEED_MODES: readonly unknown[] = ['fixed', 'increment', 'decrement', 'randomize']

/** How many saved values one box takes. A seed also stores what happens to it after a run. */
function valueCount(type: string, next: unknown): number {
  if (type === 'INT' && SEED_MODES.includes(next)) {
    return 2
  }

  return 1
}

/**
 * The inputs a node has in the file, for nodes this ComfyUI does not know.
 * Newer files list every box, so the saved values can be matched to them by position.
 */
export function savedInputs(node: WorkflowNode): InputSpec[] {
  const values = node.widgets_values
  let list: unknown[] = []

  if (Array.isArray(values)) {
    list = values
  }

  let position = 0

  const inputs = (node.inputs ?? []).map((input): InputSpec => {
    const type = typeText(input.type)
    const spec = { name: input.name, type, isRequired: false, options: { multiline: true } }

    if (isNil(input.widget)) {
      return { ...spec, widget: -1 }
    }

    const widget = position

    position += valueCount(type, list[widget + 1])

    return { ...spec, widget }
  })

  // Older files leave boxes out, so a position would point at the wrong value.
  if (Array.isArray(values) && values.length !== position) {
    return inputs.map((input) => {
      return { ...input, widget: -1 }
    })
  }

  return inputs
}

const MEDIA_FILE: readonly (readonly [MediaKind, RegExp])[] = [
  ['image', /\.(png|jpe?g|webp|bmp|gif|avif|tiff?)( \[\w+\])?$/i],
  ['video', /\.(mp4|mov|webm|mkv|avi|m4v)( \[\w+\])?$/i],
  ['audio', /\.(wav|mp3|flac|ogg|m4a|opus)( \[\w+\])?$/i],
]

const CARRIED: Record<string, LoaderOutput> = {
  IMAGE: 'image',
  MASK: 'mask',
  VIDEO: 'video',
  AUDIO: 'audio',
}

/** A node named like a loader that holds the name of a media file and gives that media out. */
export function savedLoader(node: WorkflowNode): LoaderRule | null {
  const values = widgetList(node)

  const kind = MEDIA_FILE.find(([, pattern]) => {
    return values.some((value) => {
      return isString(value) && pattern.test(value)
    })
  })?.[0]

  const outputs = (node.outputs ?? []).map((output) => {
    return CARRIED[typeText(output.type)] ?? 'none'
  })

  const isMedia = outputs.some((carried) => {
    return carried !== 'none' && carried !== 'mask'
  })

  const isStart = (node.inputs ?? []).every((input) => {
    return isNil(input.link)
  })

  if (isNil(kind) || !isMedia || !isStart || !/load|upload|input/i.test(node.type)) {
    return null
  }

  return { kind, outputs }
}

function widgetList(node: WorkflowNode): unknown[] {
  const values = node.widgets_values

  if (Array.isArray(values)) {
    return values
  }

  return (node.inputs ?? []).map((input) => {
    return widgetValue(node, { index: -1, name: input.name })
  })
}
