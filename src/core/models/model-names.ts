import { BUILTIN_MODELS } from './builtin-models'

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
