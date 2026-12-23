'use client'

import { find } from 'lodash-es'
import useSWR from 'swr'

import type { ModelSite, ModelSitesResponse, ModelSiteStatus } from '@/core/model-sites'
import { scaled } from '@/core/time-scale'
import { connectModelSite, disconnectModelSite, fetchModelSites } from '@/lib/api/model-sites'
import { MODEL_SITES_KEY } from '@/lib/api/swr-keys'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

const POLL_MS = scaled(1000)

function isWaiting(status: ModelSitesResponse | undefined): boolean {
  return (
    status?.sites.some((site) => {
      return site.isWaiting
    }) === true
  )
}

/** Sign-in state of the model sites, polled while the browser is open. */
export function useModelSites() {
  const { data, mutate } = useSWR<ModelSitesResponse>(MODEL_SITES_KEY, fetchModelSites, {
    // The app-wide limit is longer than the poll, and would swallow most of it.
    dedupingInterval: POLL_MS / 2,
    refreshInterval: (latest) => {
      if (!isWaiting(latest)) {
        return 0
      }

      return POLL_MS
    },
  })

  const statusOf = (site: ModelSite): ModelSiteStatus | null => {
    return find(data?.sites, { site }) ?? null
  }

  const connect = async (site: ModelSite): Promise<void> => {
    try {
      const { url } = await connectModelSite(site)

      await platform.openExternal(url)
    } catch (error) {
      toastError(error, 'Could not start the sign-in')
    }

    await mutate()
  }

  /** Also stops waiting for the browser. */
  const disconnect = async (site: ModelSite): Promise<void> => {
    try {
      await mutate(await disconnectModelSite(site), { revalidate: false })
    } catch (error) {
      toastError(error, 'Could not disconnect')
    }
  }

  return { statusOf, connect, disconnect }
}
