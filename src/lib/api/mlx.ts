import type { MlxAddBody, MlxEditBody } from '@/core/api/mlx'
import type { MlxRepoCheck } from '@/core/mlx/check-types'
import type { MlxStatusResponse } from '@/core/mlx/installed-model'
import { apiDelete, apiPatch, apiPost, fetcher } from '@/lib/fetcher'

import { MLX_KEY } from './swr-keys'

const RUNTIME_PATH = `${MLX_KEY}/runtime`
const MODELS_PATH = `${MLX_KEY}/models`

function modelPath(id: string, suffix = ''): string {
  return `${MODELS_PATH}/${encodeURIComponent(id)}${suffix}`
}

export function fetchMlxStatus(): Promise<MlxStatusResponse> {
  return fetcher<MlxStatusResponse>(MLX_KEY)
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

export function addMlxModel(body: MlxAddBody): Promise<MlxStatusResponse> {
  return apiPost<MlxStatusResponse>(MODELS_PATH, body)
}

export function editMlxModel(id: string, body: MlxEditBody): Promise<MlxStatusResponse> {
  return apiPatch<MlxStatusResponse>(modelPath(id), body)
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
