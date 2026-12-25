import { isEmpty, isNil } from 'lodash-es'

import { type FlatNode } from './flat-graph'
import { isUsed } from './model-build'
import { type ModelPlan, type ModelRole } from './plan-types'

export interface ConvertedModel {
  id: string
  name: string
  kind: 'image' | 'video'
  isUtility: boolean
  role: ModelRole
  isSelected: boolean
  blocked: string | null
  inputs: string[]
  notes: string[]
}

export function describe(model: ModelPlan, name: string): ConvertedModel {
  const inputs: string[] = []

  if (!isEmpty(model.prompts)) {
    inputs.push('prompt')
  }

  for (const media of model.media) {
    let label: string = media.kind

    if (media.role !== 'reference') {
      label = `${media.role} frame`
    }

    inputs.push(label)

    if (hasMask(model, media.flat)) {
      inputs.push('mask')
    }
  }

  if (!isEmpty(model.splitters)) {
    inputs.push('references')
  }

  if (!isNil(model.size)) {
    inputs.push('size')
  }

  if (!isNil(model.length)) {
    inputs.push('length')
  }

  if (!isEmpty(model.seeds)) {
    inputs.push('seed')
  }

  return {
    id: model.id,
    name,
    kind: model.kind,
    isUtility: model.isUtility,
    role: model.role,
    isSelected: model.isSelected,
    blocked: model.blocked,
    inputs,
    notes: model.notes,
  }
}

function hasMask(model: ModelPlan, flat: FlatNode): boolean {
  const outputs = flat.facts.loader?.outputs ?? []

  return outputs.some((carried, slot) => {
    return carried === 'mask' && isUsed(model, { from: flat, slot })
  })
}
