'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { FriendlyError } from '@/core/provider-errors/types'
import { useAsyncAction } from '@/lib/use-async-action'

import type { ImageGeneratorState } from './image-store-types'
import { submitImageDraft } from './image-submit'
import { useImageGeneratorStore } from './store'

interface ImageSubmitOptions {
  canSubmit: boolean
}

interface StoredError {
  draftKey: string
  error: FriendlyError
}

function imageDraftKey(state: ImageGeneratorState): string {
  return JSON.stringify({
    presetId: state.presetId,
    prompt: state.prompt,
    count: state.count,
    aspectRatio: state.aspectRatio,
    resolution: state.resolution,
    quality: state.quality,
    background: state.background,
    complexity: state.complexity ?? null,
    seed: state.seed,
    references: state.references,
    maskPrimaryImageId: state.maskPrimaryImageId,
    maskDoc: state.maskDoc,
  })
}

/**
 * Validates and submits the image draft, keeping it for the next run.
 */
export function useImageSubmit(options: ImageSubmitOptions) {
  const { canSubmit } = options
  const [storedError, setStoredError] = useState<StoredError | null>(null)

  const draftKey = useImageGeneratorStore((state) => {
    return imageDraftKey(state)
  })

  let error: FriendlyError | null = null

  if (!isNil(storedError) && storedError.draftKey === draftKey) {
    error = storedError.error
  }

  const submission = useAsyncAction(async () => {
    if (!canSubmit) {
      return
    }

    setStoredError(null)
    const next = await submitImageDraft()

    if (!isNil(next)) {
      const current = useImageGeneratorStore.getState()

      setStoredError({ draftKey: imageDraftKey(current), error: next })
    }
  })

  return { submit: submission.run, isSubmitting: submission.isRunning, error }
}
