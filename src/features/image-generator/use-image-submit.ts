'use client'

import { useAsyncAction } from '@/lib/use-async-action'

import { submitImageDraft } from './image-submit'

interface ImageSubmitOptions {
  canSubmit: boolean
}

/**
 * Validates and submits the image draft, keeping it for the next run.
 */
export function useImageSubmit(options: ImageSubmitOptions) {
  const { canSubmit } = options

  const submission = useAsyncAction(async () => {
    if (!canSubmit) {
      return
    }

    await submitImageDraft()
  })

  return { submit: submission.run, isSubmitting: submission.isRunning }
}
