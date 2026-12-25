import { isNil, range } from 'lodash-es'

import { type Origin } from './edit'
import { type FlatNode } from './flat-graph'
import { isUsed, type ModelBuild, placePicture } from './model-build'
import { frameRole } from './plan-media'

interface SplitterSlot {
  kind: 'image' | 'video' | 'videoAudio' | 'audio'

  /** Position among the slots of this kind. */
  index: number
}

const SLOT_COUNTS = { image: 9, video: 3, videoAudio: 3, audio: 3 } as const

/** The outputs of the splitter, in order. */
const SPLITTER_SLOTS: readonly SplitterSlot[] = (
  ['image', 'video', 'videoAudio', 'audio'] as const
).flatMap((kind) => {
  return range(SLOT_COUNTS[kind]).map((index) => {
    return { kind, index }
  })
})

/** Turns a packed reference list into numbered inputs that are each optional. */
export function applySplitters(build: ModelBuild): void {
  for (const flat of build.model.splitters) {
    const videos: PlacedClip[] = []

    for (const [slot, place] of SPLITTER_SLOTS.entries()) {
      if (isUsed(build.model, { from: flat, slot })) {
        const from = splitterOrigin({ build, flat, slot, videos, ...place })

        build.editor.replaceOutput({ flat, slot, from })
      }
    }
  }
}

interface PlacedClip {
  video: FlatNode
  parts: FlatNode
}

interface SplitterParams extends SplitterSlot {
  build: ModelBuild
  flat: FlatNode
  slot: number
  videos: PlacedClip[]
}

function splitterOrigin(params: SplitterParams): Origin | null {
  const { build, flat, kind, index, slot, videos } = params
  const { editor, counts, model } = build

  if (model.kind === 'image' && kind !== 'image') {
    return null
  }

  if (kind === 'image') {
    const role = frameRole({ plan: model, flat, slot }) ?? 'reference'
    const { node, present } = placePicture(build, { scope: flat.scope, role, isRequired: false })

    return onlyWhenGiven(build, { value: editor.originOf(node, 0), node, present })
  }

  if (kind === 'video') {
    counts.video += 1

    const video = build.place({
      scope: flat.scope,
      type: 'UPAIVideoRef',
      widgets: [counts.video, false, ''],
    })

    const parts = build.place({ scope: flat.scope, type: 'GetVideoComponents', widgets: [] })

    editor.connect(editor.originOf(video, 0), { flat: parts, name: 'video', type: 'VIDEO' })
    videos[index] = { video, parts }

    return onlyWhenGiven(build, { value: editor.originOf(parts, 0), node: video, present: 1 })
  }

  if (kind === 'videoAudio') {
    const clip = videos[index]

    if (isNil(clip)) {
      return null
    }

    return onlyWhenGiven(build, {
      value: editor.originOf(clip.parts, 1),
      node: clip.video,
      present: 1,
    })
  }

  counts.audio += 1

  const audio = build.place({
    scope: flat.scope,
    type: 'UPAIAudioRef',
    widgets: [counts.audio, false, ''],
  })

  return onlyWhenGiven(build, { value: editor.originOf(audio, 0), node: audio, present: 1 })
}

interface GivenParams {
  value: Origin
  node: FlatNode
  present: number
}

/** Our reference nodes return a placeholder when nothing was sent. A switch keeps it out. */
function onlyWhenGiven(build: ModelBuild, params: GivenParams): Origin {
  const { value, node, present } = params
  const { editor } = build
  const gate = build.place({ scope: node.scope, type: 'ComfySwitchNode', widgets: [false] })

  editor.connect(value, { flat: gate, name: 'on_true', type: '*' })

  editor.connect(editor.originOf(node, present), {
    flat: gate,
    name: 'switch',
    type: 'BOOLEAN',
    isWidget: true,
  })

  return { ...editor.originOf(gate, 0), type: value.type }
}
