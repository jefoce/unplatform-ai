import { isEmpty, isNil, uniqBy } from 'lodash-es'

import { isRecord } from '../guards'
import { readInputs, textList } from './node-inputs'
import type { BundleChoice, OutputPort, Unpacker } from './node-table'

const UNPACK_NAME = /unpack|extract|from_?pipe/i

/** Pictures that only go along with a result, such as a thumbnail or the start frame. */
const SIDE_PORT =
  /thumb|preview|cover|poster|mask|input|source|original|before|(^|_)(ref|reference|start|end|first|last)(_|$)/i

function isMedia(type: string): boolean {
  return type === 'IMAGE' || type === 'VIDEO'
}

/** Reads one node as an unpacker: a single required input, the bundle, and media among the outputs. */
function asUnpacker(type: string, info: unknown): Unpacker | null {
  if (!isRecord(info)) {
    return null
  }

  const required = readInputs(info).filter((input) => {
    return input.isRequired
  })

  const [bundle] = required
  const types = textList(info.output)
  const names = textList(info.output_name)

  if (isNil(bundle) || required.length > 1 || !types.some(isMedia)) {
    return null
  }

  const outputs = types.map((item, slot): OutputPort => {
    return { name: names[slot] ?? item, type: item }
  })

  return { type, input: bundle.name, bundle: bundle.type, outputs }
}

/** Type of the bundle, and of the node that saves it. */
interface BundleParams {
  bundle: string
  saver: string
  objectInfo: Readonly<Record<string, unknown>>
}

function portOf(choice: BundleChoice): OutputPort {
  return choice.unpacker.outputs[choice.slot] ?? { name: '', type: '' }
}

/** Every media output of one unpacker. Frames that come with a frame rate are a video. */
function choicesOf(unpacker: Unpacker, isVideo: boolean): BundleChoice[] {
  const hasRate = unpacker.outputs.some((port) => {
    return /^(fps|frame_rate)$/i.test(port.name)
  })

  return unpacker.outputs.flatMap((port, slot): BundleChoice[] => {
    if (!isMedia(port.type)) {
      return []
    }

    if (port.type === 'VIDEO' || isVideo || hasRate) {
      return [{ unpacker, slot, kind: 'video' }]
    }

    return [{ unpacker, slot, kind: 'image' }]
  })
}

/** Keeps the choices that pass, unless none does. */
function prefer(choices: BundleChoice[], isBetter: (port: OutputPort) => boolean): BundleChoice[] {
  const better = choices.filter((choice) => {
    return isBetter(portOf(choice))
  })

  if (isEmpty(better)) {
    return choices
  }

  return better
}

/**
 * Some packs move the finished picture around in a bundle of their own type.
 * Most of them also offer a node that takes it apart again. Lists every output that can be the
 * result, in an order that does not depend on how the pack lists its nodes.
 */
export function bundleChoices(params: BundleParams): BundleChoice[] {
  const { bundle, saver, objectInfo } = params
  const isVideo = /video/i.test(`${saver} ${bundle}`)

  const all = Object.keys(objectInfo)
    .filter((type) => {
      return UNPACK_NAME.test(type)
    })
    .toSorted()
    .flatMap((type) => {
      const unpacker = asUnpacker(type, objectInfo[type])

      if (unpacker?.bundle !== bundle) {
        return []
      }

      return choicesOf(unpacker, isVideo)
    })

  const results = prefer(all, (port) => {
    return !SIDE_PORT.test(port.name)
  })

  const fitting = prefer(results, (port) => {
    return (isVideo && port.type === 'VIDEO') || (/image/i.test(saver) && port.type === 'IMAGE')
  })

  // Two nodes that offer the same output are no choice a person has to make.
  return uniqBy(fitting, choiceLabel)
}

export function choiceLabel(choice: BundleChoice): string {
  const { name, type } = portOf(choice)

  return `${name} (${type.toLowerCase()})`
}
