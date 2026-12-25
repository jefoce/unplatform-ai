import { isEmpty, isNil } from 'lodash-es'

import { type InputSpec, textList, UPLOADS } from './node-inputs'
import type { LoaderOutput, LoaderRule, OutputRule } from './node-table'
import { bundleChoices } from './unpack'

interface OutputFactsParams {
  type: string
  info: Record<string, unknown>
  inputs: InputSpec[]

  /** Names of the inputs that have a wire in this file. */
  linked: ReadonlySet<string>
  objectInfo: Readonly<Record<string, unknown>>
}

/** ComfyUI marks end nodes. For a node it does not know, the name has to do. */
function isEndNode(type: string, info: Record<string, unknown>): boolean {
  if (isNil(info.output_node)) {
    return /save|preview|export|combine$|combine_?video|video_?combine|(video|image)_?output/i.test(
      type,
    )
  }

  return info.output_node === true
}

/** Two pictures mean a compare view, not a result. A picture and a video are two ways to hand it in. */
function mainMedia(media: InputSpec[], linked: ReadonlySet<string>): InputSpec | null {
  const [first, second] = media

  if (isNil(first) || isNil(second)) {
    return first ?? null
  }

  if (media.length > 2 || first.type === second.type) {
    return null
  }

  return (
    media.find((input) => {
      return linked.has(input.name)
    }) ?? first
  )
}

/** The result sits in a bundle, and the pack has a node that takes it out. */
function bundleOutput(params: OutputFactsParams): OutputRule | null {
  const { type, inputs, objectInfo } = params

  const found = inputs
    .filter((input) => {
      return /PIPE/.test(input.type)
    })
    .map((input) => {
      return { input, bundle: bundleChoices({ bundle: input.type, saver: type, objectInfo }) }
    })
    .find(({ bundle }) => {
      return !isEmpty(bundle)
    })

  const [first] = found?.bundle ?? []

  if (isNil(found) || isNil(first)) {
    return null
  }

  return { kind: first.kind, media: found.input.name, bundle: found.bundle }
}

/** Some packs hand everything over in one bundle, and only their save node gives frames out. */
function ownOutput(params: OutputFactsParams): OutputRule | null {
  const { type, info, inputs } = params

  const own = textList(info.output).findIndex((item) => {
    return item === 'IMAGE' || item === 'VIDEO'
  })

  const hasBundle = inputs.some((input) => {
    return /PIPE/.test(input.type)
  })

  if (own < 0 || !hasBundle) {
    return null
  }

  if (/video/i.test(type)) {
    return { kind: 'video', media: '', own }
  }

  return { kind: 'image', media: '', own }
}

export function outputFacts(params: OutputFactsParams): OutputRule | null {
  const { type, info, inputs } = params

  const media = inputs.filter((input) => {
    return input.type === 'IMAGE' || input.type === 'VIDEO'
  })

  const only = mainMedia(media, params.linked)

  if (!isEndNode(type, info)) {
    return null
  }

  if (isEmpty(media)) {
    return bundleOutput(params) ?? ownOutput(params)
  }

  if (isNil(only)) {
    return null
  }

  return savedMedia(params, only)
}

/** A save node that gets the picture or video itself. */
function savedMedia(params: OutputFactsParams, only: InputSpec): OutputRule {
  const { type, inputs } = params

  const rate = inputs.find((input) => {
    return /^(fps|frame_rate)$/.test(input.name)
  })

  const rule: OutputRule = {
    kind: 'image',
    media: only.name,
    // Editors and viewers also count as end nodes in ComfyUI. Only a saver is a sure result.
    isPreview: !/save|combine|export|write/i.test(type) || /preview|compare/i.test(type),
  }

  if (only.type === 'VIDEO' || !isNil(rate)) {
    rule.kind = 'video'
    rule.fps = rate?.name
    rule.fpsWidget = rate?.widget

    rule.audio = inputs.find((input) => {
      return input.type === 'AUDIO'
    })?.name
  }

  return rule
}

const CARRIED: Record<string, LoaderOutput> = {
  IMAGE: 'image',
  MASK: 'mask',
  VIDEO: 'video',
  AUDIO: 'audio',
  VHS_VIDEOINFO: 'info',
}

export function loaderFacts(inputs: InputSpec[], info: Record<string, unknown>): LoaderRule | null {
  const flag = Object.keys(UPLOADS).find((key) => {
    return inputs.some((input) => {
      return input.options[key] === true
    })
  })

  if (isNil(flag)) {
    return null
  }

  const names = textList(info.output_name)

  return {
    kind: UPLOADS[flag as keyof typeof UPLOADS],
    outputs: textList(info.output).map((type, slot) => {
      const name = names[slot]?.toLowerCase() ?? ''

      if (type === 'INT' && (name === 'width' || name === 'height')) {
        return name
      }

      if (type === 'INT' && /frame/.test(name)) {
        return 'frames'
      }

      return CARRIED[type] ?? 'none'
    }),
  }
}
