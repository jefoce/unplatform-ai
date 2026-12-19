'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { isEmpty, uniq } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { fetchUploads } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'

interface UseUploadsRefreshParams {
  ids: string[]
  upsert: (items: UploadItem[]) => void
  revalidateKey?: string
}

/**
 * Refreshes cached uploads on mount, focus, id changes and a model change.
 * Returns true until the first refresh settles.
 */
export function useUploadsRefresh(params: UseUploadsRefreshParams): boolean {
  const { ids, upsert, revalidateKey } = params
  const [isLoading, setIsLoading] = useState(false)
  const didLoad = useRef(false)

  const idsKey = useMemo(() => {
    return uniq(ids)
      .filter((id): id is string => {
        return Boolean(id)
      })
      .sort()
      .join(',')
  }, [ids])

  useEffect(() => {
    const refresh = () => {
      const requested = idsKey.split(',').filter(Boolean)

      if (isEmpty(requested)) {
        return
      }

      const isFirstLoad = !didLoad.current

      if (isFirstLoad) {
        setIsLoading(true)
      }

      void fetchUploads({ ids: requested })
        .then((items) => {
          upsert(items)
        })
        .catch((error) => {
          toastError(error)
        })
        .finally(() => {
          didLoad.current = true

          if (isFirstLoad) {
            setIsLoading(false)
          }
        })
    }

    refresh()
    window.addEventListener('focus', refresh)

    return () => {
      window.removeEventListener('focus', refresh)
    }
  }, [idsKey, upsert, revalidateKey])

  return isLoading
}
