import 'server-only'

import { isNil } from 'lodash-es'

import { INTERRUPT_SENDING_TEXT } from '@/core/provider-errors/app'
import type { ImageRecord } from '@/core/schemas/image-record'

import { providerStatusOf } from '../providers/provider-error'
import { loadImage, loadImageStrict, saveImage } from '../repos/images'
import { withLock } from '../sync/lock'
import { errorText, isUncertain } from './image-calls'

/** Serializes a read, patch and atomic save for one image record. */
export async function updateImage(
  id: string,
  patch: (record: ImageRecord) => ImageRecord | null,
): Promise<ImageRecord | null> {
  return withLock(id, async () => {
    const record = await loadImage(id)

    if (!record) {
      return null
    }

    const next = patch(record)

    if (!next) {
      return null
    }

    return saveImage(next)
  })
}

/**
 * Like `updateImage`, for a step that owns files of finished pictures.
 * Null means the record is gone for sure or the patch declined. A record that cannot be read
 * throws, so its files stay for the recovery.
 */
export async function updateImageStrict(
  id: string,
  patch: (record: ImageRecord) => ImageRecord | null,
): Promise<ImageRecord | null> {
  return withLock(id, async () => {
    const record = await loadImageStrict(id)

    if (isNil(record)) {
      return null
    }

    const next = patch(record)

    if (isNil(next)) {
      return null
    }

    return saveImage(next)
  })
}

/** A send that may have reached the provider keeps the charged-maybe warning. */
function failText(record: ImageRecord, error: unknown): string {
  if (record.submit?.stage === 'sending' && isUncertain(error)) {
    return INTERRUPT_SENDING_TEXT
  }

  return errorText(error)
}

export async function failImage(id: string, error: unknown): Promise<void> {
  await updateImage(id, (record) => {
    // A saving record keeps its files for reconcile, never a terminal failure.
    if (record.status !== 'submitting') {
      return null
    }

    const isMaybeCharged = record.submit?.stage === 'sending' && isUncertain(error)

    return {
      ...record,
      status: 'failed',
      error: failText(record, error),
      errorStatus: providerStatusOf(error),
      submit: undefined,
      cost: {
        ...record.cost,
        mayHaveBeenCharged: isMaybeCharged || record.cost.mayHaveBeenCharged === true,
      },
    }
  })
}
