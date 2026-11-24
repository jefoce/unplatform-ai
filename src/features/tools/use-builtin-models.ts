'use client'

import useSWR from 'swr'

import type { ModelInstallView } from '@/core/models/model-types'
import { listBuiltinModels } from '@/lib/api/models'
import { BUILTIN_MODELS_KEY } from '@/lib/api/swr-keys'

/**
 * Installed and downloadable built-in model rows.
 */
export function useBuiltinModels(): ModelInstallView[] {
  const { data } = useSWR(BUILTIN_MODELS_KEY, listBuiltinModels)

  return data ?? []
}
