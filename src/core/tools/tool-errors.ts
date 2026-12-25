import { BUILTIN_MODELS } from '../models/builtin-models'
import { CUSTOM_ERROR_RULES } from '../presets/custom/errors'
import { friendlyError } from '../provider-errors'
import type { FriendlyError } from '../provider-errors/types'
import { LowMemoryError } from './low-memory-error'
import {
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

interface EngineExitTextParams {
  isReady: boolean
}

/**
 * Sentence shown when an engine process exits.
 * The exit code belongs in the log, never in the user-facing text.
 */
export function engineExitText(params: EngineExitTextParams): string {
  if (params.isReady) {
    return 'The engine crashed. Try again or reinstall.'
  }

  return 'The engine failed to start. Try again or reinstall.'
}

/**
 * Friendly translation for a raw custom endpoint tool error, null when none matches.
 * The raw text stays in `raw` for the details popover.
 */
export function toolFriendlyError(raw: string): FriendlyError | null {
  if (!raw.startsWith('upai:')) {
    return null
  }

  const friendly = friendlyError({ raw, rules: CUSTOM_ERROR_RULES, httpRules: null })

  if (friendly.kind === 'unknown') {
    return null
  }

  return friendly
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
