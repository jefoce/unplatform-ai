'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { BLUR_PREVIEW_MAX_SIDE_PX } from '@/core/constants'
import type { BlurPreviewRequest } from '@/core/tools/blur-background'
import { previewBlur } from '@/lib/api/tools'

import { useBlurPreviewStore } from './blur-preview-store'

/**
 * Coalesces a version switch storm into one request for the final version.
 * A 150 ms window let a slow switch send a request per version, and the final
 * waited behind them on the one local tool slot.
 */
const BLUR_PREVIEW_DEBOUNCE_MS = 300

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
  const generation = useRef(0)

  useEffect(() => {
    generation.current += 1
    const current = generation.current

    // Any target change drops the shown preview before the next one loads.
    useBlurPreviewStore.getState().resetTarget()

    if (!isOpen || isNil(versionId)) {
      return
    }

    const targetVersionId = versionId
    const controller = new AbortController()

    const loadPreview = async () => {
      const request: BlurPreviewRequest = {
        recordId,
        versionId: targetVersionId,
        strength,
        maxSide: BLUR_PREVIEW_MAX_SIDE_PX,
      }

      if (!isNil(focus)) {
        request.focus = focus
      }

      setState({ image: null, isRunning: true })

      try {
        const result = await previewBlur(request, controller.signal)

        if (controller.signal.aborted || generation.current !== current) {
          return
        }

        setState({ image: result.image, isRunning: false })

        useBlurPreviewStore.getState().show({
          recordId,
          versionId: targetVersionId,
          image: result.image,
          band: result.band ?? null,
        })
      } catch {
        if (controller.signal.aborted || generation.current !== current) {
          return
        }

        setState({ image: null, isRunning: false })
      }
    }

    const timer = setTimeout(() => {
      void loadPreview()
    }, BLUR_PREVIEW_DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [recordId, versionId, strength, focus, isOpen])

  return state
}
