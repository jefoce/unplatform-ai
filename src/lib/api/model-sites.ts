import type { ModelSite, ModelSiteConnectResponse, ModelSitesResponse } from '@/core/model-sites'
import { apiDelete, apiPost, fetcher } from '@/lib/fetcher'

import { MODEL_SITES_KEY } from './swr-keys'

export function fetchModelSites(): Promise<ModelSitesResponse> {
  return fetcher<ModelSitesResponse>(MODEL_SITES_KEY)
}

export function connectModelSite(site: ModelSite): Promise<ModelSiteConnectResponse> {
  return apiPost<ModelSiteConnectResponse>(`${MODEL_SITES_KEY}/${site}`)
}

export function disconnectModelSite(site: ModelSite): Promise<ModelSitesResponse> {
  return apiDelete<ModelSitesResponse>(`${MODEL_SITES_KEY}/${site}`)
}
