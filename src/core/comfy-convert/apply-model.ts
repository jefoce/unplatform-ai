import { isNil } from 'lodash-es'

import { applyLoaders } from './apply-media'
import { applyOutput } from './apply-output'
import { applySplitters } from './apply-splitter'
import { type Origin } from './edit'
import { type FlatNode } from './flat-graph'
import { type ApplyParams, freeCorner, type ModelBuild } from './model-build'
import { settingsWidgets } from './settings-widgets'
import { targetText } from './trace'
import { placeNode } from './upai-nodes'

/** Adds one model to the copy. Returns its result node, or null when nothing could be connected. */
export function applyModel(params: ApplyParams): FlatNode | null {
  const { graph, editor, model, index } = params
  const corner = freeCorner(graph)
  let step = 0

  const build: ModelBuild = {
    ...params,
    counts: { image: 0, video: 0, audio: 0 },
    frames: new Set(),
    place: ({ scope, type, widgets }) => {
      step += 1

      return placeNode({
        editor,
        scope,
        type,
        widgets,
        pos: [corner[0] + (step - 1) * 360, corner[1] + index * 760],
      })
    },
  }

  const settings = build.place({
    scope: graph.root,
    type: 'UPAISettings',
    widgets: settingsWidgets(model),
  })

  const settingsOut = (slot: number): Origin => {
    return editor.originOf(settings, slot)
  }

  applyPrompt(build)
  applyLoaders(build)
  applySplitters(build)

  for (const target of model.width) {
    editor.drive(target, settingsOut(0))
  }

  for (const target of model.height) {
    editor.drive(target, settingsOut(1))
  }

  for (const target of model.seeds) {
    editor.drive(target, settingsOut(6))
  }

  applyLength(build, settingsOut)

  return applyOutput(build, settingsOut(3))
}

function applyPrompt(build: ModelBuild): void {
  const { editor, model } = build

  const [first] = model.prompts

  if (isNil(first)) {
    return
  }

  let negative = ''

  if (!isNil(model.negative)) {
    negative = targetText(model.negative)
  }

  const { root } = build.graph

  const node = build.place({
    scope: root,
    type: 'UPAIPrompt',
    widgets: [targetText(first), negative, true, 4000],
  })

  for (const target of model.prompts) {
    editor.drive(target, editor.originOf(node, 0))
  }

  if (!isNil(model.negative)) {
    editor.drive(model.negative, editor.originOf(node, 1))
  }
}

function applyLength(build: ModelBuild, settingsOut: (slot: number) => Origin): void {
  const { editor, model, graph } = build
  const { length } = model

  if (isNil(length)) {
    return
  }

  if (length.unit === 'frames') {
    editor.drive(length.target, settingsOut(2))

    return
  }

  const type = length.target.flat.node.outputs?.[0]?.type

  const isFloatOutput = length.target.how === 'output' && type === 'FLOAT'

  if (isFloatOutput || length.isDecimal) {
    editor.drive(length.target, settingsOut(4))

    return
  }

  // Whole-number boxes refuse a decimal, so round first.
  const whole = build.place({
    scope: graph.root,
    type: 'ComfyMathExpression',
    widgets: ['round(a)'],
  })

  editor.connect(settingsOut(4), { flat: whole, name: 'values.a', type: 'FLOAT,INT,BOOLEAN' })
  editor.drive(length.target, editor.originOf(whole, 1))
}
