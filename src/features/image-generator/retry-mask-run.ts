'use client'

import { knownImageInput } from '@/core/schemas/image-record'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import { createImage, deleteImageRecord, getImage } from '@/lib/api/images'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import { useMaskRunStore, watchMaskRun } from './mask-runs'

/**
 * Resubmits a failed mask run from the record it left in the feed.
 */
async function retryMaskRun(recordId: string): Promise<void> {
  const failed = await getImage(recordId)

  useMaskRunStore.getState().remove(recordId)

  const created = await createImage(knownImageInput(failed.input), newIdempotencyKey())

  watchMaskRun(created)
  await refreshImages()
}

/**
 * Drops one failed run and its attached record.
 */
async function dismissMaskRun(recordId: string): Promise<void> {
  useMaskRunStore.getState().remove(recordId)
  await deleteImageRecord(recordId)
  await refreshImages()
}

/**
 * Retry control callback that reports its own failures.
 */
export function handleRetryMaskRun(recordId: string): void {
  void retryMaskRun(recordId).catch(toastError)
}

/**
 * Dismiss control callback that reports its own failures.
 */
export function handleDismissMaskRun(recordId: string): void {
  void dismissMaskRun(recordId).catch(toastError)
}
