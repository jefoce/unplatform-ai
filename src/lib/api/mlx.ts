import type {
  MlxAddBody,
  MlxAddBundleBody,
  MlxAddLoraBody,
  MlxEditBody,
  MlxLimitBody,
  MlxLoraCheck,
  MlxLoraCheckBody,
  MlxMemoryBody,
  MlxPresetsBody,
} from '@/core/api/mlx'
import type { MlxRepoCheck } from '@/core/mlx/check-types'
import type { MlxStatusResponse } from '@/core/mlx/installed-model'
import type { MlxMemoryView } from '@/core/mlx/memory-view'
import type { MlxTerms, MlxTermsBody } from '@/core/mlx/repo-terms'
import { apiDelete, apiPatch, apiPost, fetcher } from '@/lib/fetcher'

import { withQuery } from './query'
import { MLX_KEY, MLX_TERMS_KEY } from './swr-keys'

const RUNTIME_PATH = `${MLX_KEY}/runtime`
const MODELS_PATH = `${MLX_KEY}/models`

function modelPath(id: string, suffix = ''): string {
  return `${MODELS_PATH}/${encodeURIComponent(id)}${suffix}`
}

export function fetchMlxStatus(): Promise<MlxStatusResponse> {
  return fetcher<MlxStatusResponse>(MLX_KEY)
}

export function setMlxMemoryLimit(body: MlxLimitBody): Promise<MlxStatusResponse> {
  return apiPatch<MlxStatusResponse>(MLX_KEY, body)
}

export function installMlxEngine(): Promise<MlxStatusResponse> {
  return apiPost<MlxStatusResponse>(RUNTIME_PATH)
}

export function removeMlxEngine(): Promise<MlxStatusResponse> {
  return apiDelete<MlxStatusResponse>(RUNTIME_PATH)
}

export function checkMlxRepo(link: string): Promise<MlxRepoCheck> {
  return apiPost<MlxRepoCheck>(`${MLX_KEY}/check`, { link })
}

export function checkMlxMemory(body: MlxMemoryBody): Promise<MlxMemoryView> {
  return apiPost<MlxMemoryView>(`${MLX_KEY}/memory`, body)
}

export function fetchMlxTerms(repoId: string): Promise<MlxTerms> {
  return fetcher<MlxTerms>(withQuery(MLX_TERMS_KEY, { repoId }))
}

export function acceptMlxTerms(body: MlxTermsBody): Promise<MlxTerms> {
  return apiPost<MlxTerms>(MLX_TERMS_KEY, body)
}

export function addMlxModel(body: MlxAddBody): Promise<MlxStatusResponse> {
  return apiPost<MlxStatusResponse>(MODELS_PATH, body)
}

export function editMlxModel(id: string, body: MlxEditBody): Promise<MlxStatusResponse> {
  return apiPatch<MlxStatusResponse>(modelPath(id), body)
}

export function saveMlxPresets(id: string, body: MlxPresetsBody): Promise<MlxStatusResponse> {
  return apiPatch<MlxStatusResponse>(modelPath(id, '/presets'), body)
}

export function checkMlxLora(body: MlxLoraCheckBody): Promise<MlxLoraCheck> {
  return apiPost<MlxLoraCheck>(`${MLX_KEY}/loras`, body)
}

export function addMlxLora(id: string, body: MlxAddLoraBody): Promise<MlxStatusResponse> {
  return apiPost<MlxStatusResponse>(modelPath(id, '/loras'), body)
}

export function addMlxBundle(id: string, body: MlxAddBundleBody): Promise<MlxStatusResponse> {
  return apiPost<MlxStatusResponse>(modelPath(id, '/bundle'), body)
}

export function pauseMlxModel(id: string): Promise<MlxStatusResponse> {
  return apiPost<MlxStatusResponse>(modelPath(id, '/cancel'))
}

export function resumeMlxModel(id: string): Promise<MlxStatusResponse> {
  return apiPost<MlxStatusResponse>(modelPath(id, '/resume'))
}

export function deleteMlxModel(id: string): Promise<MlxStatusResponse> {
  return apiDelete<MlxStatusResponse>(modelPath(id))
}
