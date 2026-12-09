import { isNil } from 'lodash-es'

import { BUILTIN_MODELS } from './builtin-models'
import type { ModelTier } from './model-constants'

/**
 * Display name of a built-in pack.
 * An unknown id falls back to itself.
 */
export function builtinModelName(id: string): string {
  const model = BUILTIN_MODELS.find((entry) => {
    return entry.id === id
  })

  return model?.name ?? id
}

/**
 * Tier of a built-in pack, null for an unknown or absent id.
 */
export function builtinModelTier(id: string | null): ModelTier | null {
  if (isNil(id)) {
    return null
  }

  const model = BUILTIN_MODELS.find((entry) => {
    return entry.id === id
  })

  return model?.tier ?? null
}
