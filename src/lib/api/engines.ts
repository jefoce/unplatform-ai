import type { EnginePacksResponse, EnginePackView } from '@/core/engines/engine-types'
import { apiDelete, apiPost, fetcher } from '@/lib/fetcher'

import {
  ENGINE_PACKS_KEY,
  enginePackCancelPath,
  enginePackDownloadPath,
  enginePackPath,
} from './swr-keys'

export function fetchEnginePacks(): Promise<EnginePacksResponse> {
  return fetcher<EnginePacksResponse>(ENGINE_PACKS_KEY)
}

export function downloadEnginePack(id: string): Promise<EnginePackView> {
  return apiPost<EnginePackView>(enginePackDownloadPath(id))
}

export function cancelEnginePack(id: string): Promise<void> {
  return apiPost<void>(enginePackCancelPath(id))
}

export function deleteEnginePack(id: string): Promise<void> {
  return apiDelete<void>(enginePackPath(id))
}
