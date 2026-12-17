'use client'

import useSWR from 'swr'

import type { ModelInstallView } from '@/core/models/model-types'
import { listBuiltinModels } from '@/lib/api/models'
import { BUILTIN_MODELS_KEY } from '@/lib/api/swr-keys'

interface UseBuiltinModelsParams {
  isEnabled?: boolean
}

/**
 * Installed and downloadable built-in model rows.
 */
export function useBuiltinModels(params?: UseBuiltinModelsParams): ModelInstallView[] {
  const key = params?.isEnabled === false ? null : BUILTIN_MODELS_KEY
  const { data } = useSWR(key, listBuiltinModels)

  return data ?? []
}
