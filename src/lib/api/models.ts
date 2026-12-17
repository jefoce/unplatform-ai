import type { ModelInstallView, StorageScan } from '@/core/models/model-types'
import { apiDelete, apiPost, fetcher } from '@/lib/fetcher'

import {
  BUILTIN_MODELS_KEY,
  modelCancelPath,
  modelDownloadPath,
  modelPath,
  STORAGE_KEY,
} from './swr-keys'

export function listBuiltinModels(): Promise<ModelInstallView[]> {
  return fetcher<ModelInstallView[]>(BUILTIN_MODELS_KEY)
}

export function startModelDownload(id: string): Promise<ModelInstallView> {
  return apiPost<ModelInstallView>(modelDownloadPath(id))
}

export function cancelModelDownload(id: string): Promise<void> {
  return apiPost<void>(modelCancelPath(id))
}

export function deleteModel(id: string): Promise<void> {
  return apiDelete<void>(modelPath(id))
}

export function listStorage(): Promise<StorageScan> {
  return fetcher<StorageScan>(STORAGE_KEY)
}
