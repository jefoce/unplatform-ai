'use client'

import { type Dispatch, type SetStateAction, useEffect, useMemo, useRef, useState } from 'react'
import { isNil, uniqBy } from 'lodash-es'
import useSWR from 'swr'

import type { ImageListResult } from '@/core/api/image'
import { HISTORY_POLL_MS } from '@/core/constants'
import { isPreviewPending } from '@/core/feed/preview-pending'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { useWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { fetchActiveImages, fetchImagePage, imagePageKey } from '@/lib/api/images'
import { ACTIVE_IMAGES_KEY } from '@/lib/api/swr-keys'

const NO_RECORDS: ImageRecord[] = []

interface ActiveImageWatch {
  records: ImageRecord[]
  activeCount: number
}

interface TerminalImageFetchParams {
  isHidden: boolean
  data: ImageListResult | undefined
  serverActive: ImageRecord[]
  watchedIds: string[]
  pollVersion: number
  setFinished: Dispatch<SetStateAction<ImageRecord[]>>
}

function idsOf(records: ImageRecord[]): string[] {
  return records.map((record) => {
    return record.id
  })
}

function activeIdsOf(records: ImageRecord[]): string[] {
  return idsOf(records.filter(isImageActive))
}

function terminalIdsOf(records: ImageRecord[]): string[] {
  return idsOf(
    records.filter((record) => {
      return !isImageActive(record)
    }),
  )
}

function hasPreviewPending(records: GenerationRecord[]): boolean {
  return records.some((record) => {
    return isPreviewPending(record)
  })
}

interface ActiveImageIntervalParams {
  latest: ImageListResult | undefined
  hasPreviewPending: boolean
  isWatchingActive: boolean
}

function activeImageInterval(params: ActiveImageIntervalParams): number {
  const { latest, hasPreviewPending, isWatchingActive } = params
  const count = latest?.activeCount ?? 0

  if (count > 0 || hasPreviewPending || isWatchingActive) {
    return HISTORY_POLL_MS
  }

  return 0
}

/**
 * Fetches the terminal record once a watched id leaves the server active list.
 */
function useTerminalImageFetch(params: TerminalImageFetchParams): void {
  const { isHidden, data, serverActive, watchedIds, pollVersion, setFinished } = params
  const inFlight = useRef<Set<string>>(new Set())
  const isMounted = useRef(true)

  useEffect(() => {
    isMounted.current = true

    return () => {
      isMounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!isHidden || isNil(data)) {
      return
    }

    const serverIds = new Set(idsOf(serverActive))

    const gone = watchedIds.filter((id) => {
      return !serverIds.has(id) && !inFlight.current.has(id)
    })

    if (gone.length === 0) {
      return
    }

    for (const id of gone) {
      inFlight.current.add(id)
    }

    void fetchImagePage(imagePageKey({ ids: gone }))
      .then((result) => {
        if (!isMounted.current || terminalIdsOf(result.items).length === 0) {
          return
        }

        setFinished((records) => {
          return uniqBy([...result.items, ...records], 'id')
        })
      })
      .catch(() => {
        // The next active poll retries the terminal fetch.
      })
      .finally(() => {
        for (const id of gone) {
          inFlight.current.delete(id)
        }
      })
  }, [data, isHidden, pollVersion, serverActive, setFinished, watchedIds])
}

/**
 * Watches active image jobs while the workspace hides the image feed.
 */
export function useActiveImageWatch(
  knownRecords: ImageRecord[],
  videoRecords: GenerationRecord[] = [],
): ActiveImageWatch {
  const tab = useWorkspaceTab()
  const isHidden = tab !== 'image'

  const key = isHidden ? ACTIVE_IMAGES_KEY : null

  const [finished, setFinished] = useState<ImageRecord[]>([])
  const [pollVersion, setPollVersion] = useState(0)

  const isPreviewQueued = hasPreviewPending(videoRecords)

  const resolvedIds = useMemo(() => {
    return new Set(terminalIdsOf(finished))
  }, [finished])

  const watchedIds = useMemo(() => {
    return activeIdsOf(knownRecords).filter((id) => {
      return !resolvedIds.has(id)
    })
  }, [knownRecords, resolvedIds])

  const { data } = useSWR<ImageListResult>(key, fetchActiveImages, {
    keepPreviousData: true,
    revalidateOnFocus: false,
    refreshInterval: (latest) => {
      return activeImageInterval({
        latest,
        hasPreviewPending: isPreviewQueued,
        isWatchingActive: watchedIds.length > 0,
      })
    },
    onSuccess: () => {
      // Equal active lists keep the same data object, so count polls to retry.
      setPollVersion((version) => {
        return version + 1
      })
    },
  })

  const serverActive = useMemo(() => {
    return data?.items ?? NO_RECORDS
  }, [data])

  useTerminalImageFetch({
    isHidden,
    data,
    serverActive,
    watchedIds,
    pollVersion,
    setFinished,
  })

  const active = useMemo(() => {
    if (watchedIds.length === 0) {
      return serverActive
    }

    const watched: ImageRecord[] = []

    for (const record of knownRecords) {
      if (watchedIds.includes(record.id)) {
        watched.push(record)
      }
    }

    return uniqBy([...serverActive, ...watched], 'id')
  }, [knownRecords, serverActive, watchedIds])

  const records = useMemo(() => {
    return uniqBy([...active, ...finished], 'id')
  }, [active, finished])

  if (!isHidden) {
    return { records: NO_RECORDS, activeCount: 0 }
  }

  return { records, activeCount: Math.max(data?.activeCount ?? 0, active.length) }
}
