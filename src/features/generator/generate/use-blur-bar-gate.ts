'use client'

import { useCallback, useRef, useState } from 'react'
import { isEmpty } from 'lodash-es'

import { DEPTH_MODEL_ID } from '@/core/tools/depth-map'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'

interface UseBlurBarGateParams {
  download: ToolModelDownload
  show: () => void
  hideNow: () => void
}

export interface BlurBarGate {
  isOptionsOpen: boolean
  attempt: number
  handleOptionsOpenChange: (isOpenNow: boolean) => void
  handleMissingModels: (missingModelIds: string[]) => void
}

/**
 * Model check and download retry for the Blur bar preview.
 */
export function useBlurBarGate(params: UseBlurBarGateParams): BlurBarGate {
  const { download, show, hideNow } = params
  const [isOptionsOpen, setIsOptionsOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const isOptionsOpenRef = useRef(false)
  const handledMissingRef = useRef('')
  const { check, openFor } = download

  const handlePreviewReady = (): void => {
    if (!isOptionsOpenRef.current) {
      return
    }

    show()

    setAttempt((value) => {
      return value + 1
    })
  }

  const handleOptionsOpenChange = (isOpenNow: boolean): void => {
    isOptionsOpenRef.current = isOpenNow
    setIsOptionsOpen(isOpenNow)

    if (!isOpenNow) {
      handledMissingRef.current = ''
      hideNow()

      return
    }

    check({ modelIds: [DEPTH_MODEL_ID], onReady: handlePreviewReady })
  }

  const handleMissingModels = useCallback(
    (missingModelIds: string[]): void => {
      if (isEmpty(missingModelIds)) {
        return
      }

      const key = missingModelIds.join(',')

      if (handledMissingRef.current === key) {
        return
      }

      handledMissingRef.current = key

      openFor(missingModelIds, () => {
        handledMissingRef.current = ''

        if (!isOptionsOpenRef.current) {
          return
        }

        show()

        setAttempt((value) => {
          return value + 1
        })
      })
    },
    [openFor, show],
  )

  return { isOptionsOpen, attempt, handleOptionsOpenChange, handleMissingModels }
}
