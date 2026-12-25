import { isNil } from 'lodash-es'

import { type Origin } from './edit'
import { type FlatNode } from './flat-graph'
import { type ModelBuild } from './model-build'
import { openResult } from './open-result'
import { MODE_MUTED } from './workflow'

/** Adds the model and result nodes. Returns null when the result has nothing connected to it. */
export function applyOutput(build: ModelBuild, settingsFps: Origin): FlatNode | null {
  const { editor, model, name, modelId } = build
  const { output } = model
  const rule = output.facts.output
  const { scope } = output
  const result = openResult(build)

  if (isNil(rule) || isNil(result)) {
    return null
  }

  let format = 'png'
  let crf = 0

  if (model.kind === 'video') {
    format = 'mp4'
    crf = 19
  }

  const head = build.place({
    scope,
    type: 'UPAIModel',
    widgets: [modelId, name, '', model.kind, true, 0, model.role, '', '', '', ''],
  })

  const end = build.place({
    scope,
    type: 'UPAIOutput',
    widgets: [format, crf, true, '', false, model.fps],
  })

  editor.connect(editor.originOf(head, 0), { flat: end, name: 'model', type: 'UPAI_MODEL' })

  editor.connect(result.media, { flat: end, ...result.port })

  if (!isNil(result.audio)) {
    editor.connect(result.audio, { flat: end, name: 'audio', type: 'AUDIO' })
  }

  editor.connect(outputRate(build, { settingsFps, rate: result.rate }), {
    flat: end,
    name: 'fps',
    type: 'FLOAT',
    isWidget: true,
  })

  // A node that gives the frames out itself has to keep running.
  if (isNil(rule.own)) {
    output.node.mode = MODE_MUTED
  }

  return end
}

/**
 * The frame rate for the result node.
 * The pack only finds the settings node when it sits on the path to the result, so a rate that
 * comes from the clip goes through a formula that also reads the settings.
 */
interface RateParams {
  settingsFps: Origin

  /** The rate the bundle holds, when there is one. */
  rate: Origin | null
}

function outputRate(build: ModelBuild, params: RateParams): Origin {
  const { settingsFps, rate } = params
  const { editor, model } = build
  const linked = rate

  if (isNil(linked)) {
    return settingsFps
  }

  const pass = build.place({
    scope: model.output.scope,
    type: 'ComfyMathExpression',
    widgets: ['a'],
  })

  editor.connect(linked, { flat: pass, name: 'values.a', type: 'FLOAT,INT,BOOLEAN' })
  editor.connect(settingsFps, { flat: pass, name: 'values.b', type: 'FLOAT,INT,BOOLEAN' })

  return editor.originOf(pass, 0)
}
