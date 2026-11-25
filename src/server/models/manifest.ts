import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { BUILTIN_MODELS } from '@/core/models/builtin-models'
import { type BuiltinModel, BuiltinModelSchema } from '@/core/models/model-schema'
import {
  DEFAULT_MODEL_ID_BY_ROLE,
  resolveModelId,
  type ToolModelRole,
} from '@/core/models/model-types'

import { globalState } from '../global-state'

const BuiltinModelListSchema = z.array(BuiltinModelSchema)

interface ManifestState {
  models: readonly BuiltinModel[] | null
}

const state = globalState<ManifestState>('builtinModels', () => {
  return { models: null }
})

/**
 * Parses the static manifest once.
 * A bad entry fails the first request.
 */
export function listBuiltinModels(): readonly BuiltinModel[] {
  if (isNil(state.models)) {
    state.models = BuiltinModelListSchema.parse(BUILTIN_MODELS)
  }

  return state.models
}

export function findBuiltinModel(id: string): BuiltinModel | undefined {
  const resolved = resolveModelId(id)

  return listBuiltinModels().find((model) => {
    return model.id === resolved
  })
}

interface BuiltinModelForRoleParams {
  role: ToolModelRole
  modelId?: string | null
}

/**
 * Model for a run, falling back to the role default.
 * Null when the id is unknown or belongs to another role.
 */
export function findBuiltinModelForRole(params: BuiltinModelForRoleParams): BuiltinModel | null {
  const { role, modelId } = params
  const id = modelId ?? DEFAULT_MODEL_ID_BY_ROLE[role]
  const model = findBuiltinModel(id)

  if (isNil(model) || model.role !== role) {
    return null
  }

  return model
}
