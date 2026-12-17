import useSWR, { type SWRResponse } from 'swr'
import { z } from 'zod'

import { apiRequest } from '@/lib/fetcher'

import { HEALTH_KEY } from './swr-keys'

const HealthSchema = z.looseObject({
  ready: z.boolean(),
  demo: z.boolean(),
})

export type ServerHealth = z.infer<typeof HealthSchema>

async function loadHealth(): Promise<ServerHealth> {
  const body = await apiRequest<unknown>(HEALTH_KEY, { cache: 'no-store' })

  return HealthSchema.parse(body)
}

/**
 * Polls the local server so the window can show a reconnect state.
 */
export function useServerHealth(): SWRResponse<ServerHealth, unknown> {
  return useSWR(HEALTH_KEY, loadHealth, {
    refreshInterval: 2000,
    errorRetryInterval: 2000,
    revalidateOnFocus: false,
  })
}
