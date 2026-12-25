'use client'

import { type ReactNode, useMemo } from 'react'
import { uniqBy } from 'lodash-es'

import { type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { useEditRunWatch } from '@/features/history/edit-runs/use-edit-run-watch'
import { HistoryContext, useHistory } from '@/features/history/list/use-history'
import { JobsImageRecordsContext } from '@/features/history/list/use-jobs'
import { useJobNotifications } from '@/features/history/status/use-job-notifications'
import { useMaskRunWatch } from '@/features/image-generator/use-mask-run-watch'
import { useActiveImageWatch } from '@/features/workspace/use-active-image-watch'
import { useCreditsFocusRefresh } from '@/lib/api/credits'

import { useMaskVersionEditRequest } from './use-mask-version-edit-request'
import { useUseMaskRequest } from './use-use-mask-request'

export interface JobWatcherProps {
  imageRecords: ImageRecord[]
  children: ReactNode
}

/** Watches both job kinds and provides the history feed, whichever tab is shown. */
export function JobWatcher(props: JobWatcherProps) {
  const { imageRecords, children } = props
  const history = useHistory()
  const watch = useActiveImageWatch(imageRecords, history.records)

  useCreditsFocusRefresh()
  useMaskVersionEditRequest()
  useUseMaskRequest()
  useMaskRunWatch()
  useEditRunWatch(history.activeCount)

  const watchedImages = useMemo(() => {
    return uniqBy([...watch.records, ...imageRecords], 'id')
  }, [imageRecords, watch.records])

  const imageActive = watchedImages.filter(isImageActive).length
  const activeCount = history.activeCount + Math.max(watch.activeCount, imageActive)

  useJobNotifications({
    records: history.records,
    imageRecords: watchedImages,
    activeCount,
    isLoading: history.isLoading,
  })

  return (
    <HistoryContext.Provider value={history}>
      <JobsImageRecordsContext.Provider value={watchedImages}>
        {children}
      </JobsImageRecordsContext.Provider>
    </HistoryContext.Provider>
  )
}
