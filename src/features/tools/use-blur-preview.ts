'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { BLUR_PREVIEW_MAX_SIDE_PX } from '@/core/constants'
import type { BlurPreviewRequest } from '@/core/tools/blur-background'
import { BLUR_PREVIEW_ROUTE } from '@/lib/api/tools'
import { apiPost } from '@/lib/fetcher'

import { useBlurPreviewStore } from './blur-preview-store'

const BLUR_PREVIEW_DEBOUNCE_MS = 150

interface BlurPreviewResult {
  image: string
  band?: string
}

interface UseBlurPreviewParams {
  recordId: string
  versionId: string | null
  strength: number
  focus: number | null
  isOpen: boolean
}

export interface BlurPreviewState {
  image: string | null
  isRunning: boolean
}

/**
 * Debounced Blur background preview for the version on stage.
 */
export function useBlurPreview(params: UseBlurPreviewParams): BlurPreviewState {
  const { recordId, versionId, strength, focus, isOpen } = params
  const [state, setState] = useState<BlurPreviewState>({ image: null, isRunning: false })
  const requestId = useRef(0)

  const loadPreview = useCallback(async () => {
    if (isNil(versionId)) {
      return
    }

    const current = requestId.current + 1

    requestId.current = current

    setState((previous) => {
      return { ...previous, isRunning: true }
    })

    const request: BlurPreviewRequest = {
      recordId,
      versionId,
      strength,
      maxSide: BLUR_PREVIEW_MAX_SIDE_PX,
    }

    if (!isNil(focus)) {
      request.focus = focus
    }

    try {
      const result = await apiPost<BlurPreviewResult>(BLUR_PREVIEW_ROUTE, request)

      if (requestId.current !== current) {
        return
      }

      setState({ image: result.image, isRunning: false })

      useBlurPreviewStore.getState().show({
        recordId,
        image: result.image,
        band: result.band ?? null,
      })
    } catch {
      if (requestId.current === current) {
        setState((previous) => {
          return { ...previous, isRunning: false }
        })
      }
    }
  }, [recordId, versionId, strength, focus])

  useEffect(() => {
    if (!isOpen || isNil(versionId)) {
      useBlurPreviewStore.getState().clear()

      return
    }

    const timer = setTimeout(() => {
      void loadPreview()
    }, BLUR_PREVIEW_DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
    }
  }, [versionId, isOpen, loadPreview])

  return state
}
