import { BUILTIN_MODELS } from '../models/builtin-models'
import {
  LowMemoryError,
  type ModelMissingBody,
  modelMissingError,
  TOOL_MODEL_MISSING_ERROR,
  type ToolErrorBody,
  type ToolMissingModel,
} from './tool-types'

function missingModelEntry(modelId: string): ToolMissingModel {
  const model = BUILTIN_MODELS.find((entry) => {
    return entry.id === modelId
  })

  return {
    id: modelId,
    title: model?.name ?? modelId,
    bytes: model?.archiveBytes ?? 0,
  }
}

/**
 * Error raised when a tool pack is not installed.
 * Routes return its body as 409 and the runner stores it on the record.
 */
export class ModelMissingError extends Error {
  readonly code = TOOL_MODEL_MISSING_ERROR
  readonly models: ToolMissingModel[]

  constructor(modelIds: readonly string[]) {
    const models = modelIds.map((id) => {
      return missingModelEntry(id)
    })

    super(
      models
        .map((model) => {
          return modelMissingError(model.id)
        })
        .join(', '),
    )

    this.name = 'ModelMissingError'
    this.models = models
  }

  get body(): ModelMissingBody {
    return { code: this.code, models: this.models }
  }
}

/**
 * Typed body for a caught tool error, or null for an unrelated error.
 */
export function toolErrorBody(error: unknown): ToolErrorBody | null {
  if (error instanceof ModelMissingError || error instanceof LowMemoryError) {
    return error.body
  }

  return null
}
