import { isNil } from 'lodash-es'

import { type Origin } from './edit'
import { type FlatNode } from './flat-graph'
import { isUsed, type ModelBuild, placePicture } from './model-build'
import { type LoaderOutput } from './node-table'
import { type MediaPlan, type ModelPlan } from './plan-types'

export function applyLoaders(build: ModelBuild): void {
  for (const media of build.model.media) {
    if (media.kind === 'video') {
      applyVideoLoader(build, media)
    } else if (media.kind === 'audio') {
      build.counts.audio += 1

      const node = build.place({
        scope: media.flat.scope,
        type: 'UPAIAudioRef',
        widgets: [build.counts.audio, true, ''],
      })

      build.editor.replaceOutput({
        flat: media.flat,
        slot: 0,
        from: build.editor.originOf(node, 0),
      })
    } else {
      applyImageLoader(build, media)
    }
  }
}

function applyImageLoader(build: ModelBuild, media: MediaPlan): void {
  const { editor } = build
  const { flat, role } = media
  const rule = flat.facts.loader
  const placed = placePicture(build, { scope: flat.scope, role, isRequired: true })
  const image = editor.originOf(placed.node, 0)

  if (!isNil(rule?.imageInput)) {
    editor.connect(image, { flat, name: rule.imageInput, type: 'IMAGE' })

    return
  }

  for (const [slot, carried] of (rule?.outputs ?? []).entries()) {
    if (isUsed(build.model, { from: flat, slot })) {
      const from = pictureOrigin({ build, flat, carried, image, imageIndex: placed.imageIndex })

      if (!isNil(from)) {
        editor.replaceOutput({ flat, slot, from })
      }
    }
  }
}

interface PictureOriginParams {
  build: ModelBuild
  flat: FlatNode
  carried: LoaderOutput
  image: Origin
  imageIndex: number
}

/** What our picture node offers in place of one loader output. */
function pictureOrigin(params: PictureOriginParams): Origin | null {
  const { build, flat, carried, image, imageIndex } = params
  const { editor } = build
  const { scope } = flat

  if (carried === 'image') {
    return image
  }

  if (carried === 'mask') {
    const widgets = maskWidgets(build, imageIndex)

    return editor.originOf(build.place({ scope, type: 'UPAIMask', widgets }), 0)
  }

  if (carried === 'width' || carried === 'height') {
    const size = build.place({ scope, type: 'GetImageSize', widgets: [] })

    editor.connect(image, { flat: size, name: 'image', type: 'IMAGE' })

    return editor.originOf(size, Number(carried === 'height'))
  }

  return null
}

const masksPlaced = new WeakMap<ModelPlan, number>()

function maskWidgets(build: ModelBuild, imageIndex: number): unknown[] {
  const index = (masksPlaced.get(build.model) ?? 0) + 1

  masksPlaced.set(build.model, index)

  return [index, imageIndex, true, false, 0, 0, '', 'single', 1024, 1, 'default', '']
}

function applyVideoLoader(build: ModelBuild, media: MediaPlan): void {
  const { editor, counts, model } = build
  const { flat } = media
  const { scope } = flat

  counts.video += 1
  const video = build.place({ scope, type: 'UPAIVideoRef', widgets: [counts.video, true, ''] })
  const parts = build.place({ scope, type: 'GetVideoComponents', widgets: [] })

  editor.connect(editor.originOf(video, 0), { flat: parts, name: 'video', type: 'VIDEO' })

  const origins: Partial<Record<LoaderOutput, Origin>> = {
    video: editor.originOf(video, 0),
    image: editor.originOf(parts, 0),
    audio: editor.originOf(parts, 1),
    frames: editor.originOf(video, 4),
  }

  for (const [slot, carried] of (flat.facts.loader?.outputs ?? []).entries()) {
    const from = origins[carried]

    if (!isNil(from)) {
      editor.replaceOutput({ flat, slot, from })
    }
  }

  // VHS_VideoInfo lists source values first, then the same five for the loaded clip.
  const readers = model.closure.edges.filter((edge) => {
    return edge.from.key === flat.key && edge.to.node.type === 'VHS_VideoInfo'
  })

  for (const reader of readers) {
    const size = build.place({ scope: reader.to.scope, type: 'GetImageSize', widgets: [] })

    editor.connect(origins.image ?? editor.originOf(parts, 0), {
      flat: size,
      name: 'image',
      type: 'IMAGE',
    })

    const facts = [
      editor.originOf(parts, 2),
      editor.originOf(video, 4),
      editor.originOf(video, 3),
      editor.originOf(size, 0),
      editor.originOf(size, 1),
    ]

    for (let slot = 0; slot < 10; slot += 1) {
      const from = facts[slot % 5]

      if (!isNil(from)) {
        editor.replaceOutput({ flat: reader.to, slot, from })
      }
    }
  }
}
