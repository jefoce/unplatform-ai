import { isNil } from 'lodash-es'

import { pair } from './canvas-groups'
import { type Origin } from './edit'
import { type ModelBuild } from './model-build'
import type { BundleChoice, OutputRule } from './node-table'
import { typeText } from './workflow'

interface ResultPort {
  name: string
  type: string
}

/** Everything our result node needs from the author's save node. */
interface OpenResult {
  media: Origin

  /** Where the picture or video goes in on our side. */
  port: ResultPort
  audio: Origin | null
  rate: Origin | null
}

const VIDEO_PORT: ResultPort = { name: 'video', type: 'VIDEO' }

const PICTURE_PORT: ResultPort = { name: 'images', type: 'IMAGE,VIDEO' }

function portFor(type: string): ResultPort {
  if (type === 'VIDEO') {
    return VIDEO_PORT
  }

  return PICTURE_PORT
}

/** Finds what the save node was given. A private bundle is taken apart first. */
export function openResult(build: ModelBuild): OpenResult | null {
  const { editor, model } = build
  const { output } = model
  const rule = output.facts.output

  if (isNil(rule)) {
    return null
  }

  if (!isNil(model.bundle)) {
    return openBundle(build, { rule, choice: model.bundle })
  }

  const audio = editor.rawOrigin(output, rule.audio ?? '')
  const rate = editor.rawOrigin(output, rule.fps ?? '')

  if (!isNil(rule.own)) {
    const media = editor.originOf(output, rule.own)

    return { media, port: portFor(media.type), audio, rate }
  }

  const media = editor.rawOrigin(output, rule.media)

  if (isNil(media)) {
    return null
  }

  // Links of old files can hold a stale type, so the socket of the save node decides.
  const input = output.node.inputs?.find((item) => {
    return item.name === rule.media
  })

  return { media, port: portFor(typeText(input?.type)), audio, rate }
}

interface BundleParams {
  rule: OutputRule
  choice: BundleChoice
}

/** Adds the pack's own node that takes the result out of its bundle. */
function openBundle(build: ModelBuild, params: BundleParams): OpenResult | null {
  const { editor } = build
  const { output } = build.model
  const { rule, choice } = params
  const unpack = choice.unpacker
  const bundle = editor.rawOrigin(output, rule.media)

  if (isNil(bundle)) {
    return null
  }

  const [x, y] = pair(output.node.pos)

  const node = editor.addNode({
    scope: output.scope,
    type: unpack.type,
    inputs: [{ name: unpack.input, type: unpack.bundle }],
    outputs: [...unpack.outputs],
    widgets: [],
    pos: [x, y - 420],
    size: [260, 380],
  })

  editor.connect(bundle, { flat: node, name: unpack.input, type: unpack.bundle })

  const originNamed = (name: string): Origin | null => {
    const slot = unpack.outputs.findIndex((port) => {
      return port.name === name
    })

    if (slot < 0) {
      return null
    }

    return editor.originOf(node, slot)
  }

  const media = editor.originOf(node, choice.slot)

  return { media, port: portFor(media.type), audio: originNamed('audio'), rate: originNamed('fps') }
}
