import 'server-only'

import { isNil } from 'lodash-es'

import { maskUploadIds } from '@/core/mask/areas'
import { type ImageOutput, type ImageRecord, isImageActive } from '@/core/schemas/image-record'

import { cancelScheduledImageSubmit } from '../jobs/image-submit-queue'
import { deleteRecordCascade, imageMediaRefs } from '../jobs/record-cascade'
import { assertNoPendingJobUsesRecord } from '../jobs/record-delete-guard'
import { assertNoBlockingToolsForRecords, cancelToolsForRecords } from '../jobs/tool-queue'
import { removeThumbsForRefs } from '../media/thumb-cleanup'
import {
  deleteImageFiles,
  getImage,
  listImages,
  removeImageOutputFile,
  saveImage,
} from '../repos/images'
import { uploadIdsForSourceRecord } from '../repos/upload-record'
import { withLock } from '../sync/lock'

export type DeleteImageResult = 'deleted' | 'not_found' | 'active'
export type DeleteOutputResult = 'deleted' | 'not_found' | 'active'
export type CancelImageResult = 'cancelled' | 'not_grace' | 'not_found'

interface SetOutputFavoriteParams {
  recordId: string
  outputId: string
  favorite: boolean
}

/** Sets one saved output's favorite flag under its record lock. */
export async function setOutputFavorite(
  params: SetOutputFavoriteParams,
): Promise<ImageRecord | null> {
  const { recordId, outputId, favorite: isFavorite } = params

  return withLock(recordId, async () => {
    const record = await getImage(recordId)

    if (!record) {
      return null
    }

    const isSaved = record.outputs.some((item) => {
      return item.id === outputId && item.status === 'saved'
    })

    if (!isSaved) {
      return null
    }

    const outputs = record.outputs.map((item): ImageOutput => {
      if (item.id !== outputId || item.status !== 'saved') {
        return item
      }

      return { ...item, favorite: isFavorite }
    })

    return saveImage({ ...record, outputs })
  })
}

interface DeleteOutputParams {
  recordId: string
  outputId: string
}

/**
 * Removes one output file. The record goes too when it held the last output.
 */
export async function deleteOutput(params: DeleteOutputParams): Promise<DeleteOutputResult> {
  const { recordId, outputId } = params
  const initial = await getImage(recordId)

  if (!initial) {
    return 'not_found'
  }

  if (isImageActive(initial)) {
    return 'active'
  }

  const hasOutput = initial.outputs.some((item) => {
    return item.id === outputId
  })

  if (!hasOutput) {
    return 'not_found'
  }

  const isLastOutput = initial.outputs.every((item) => {
    return item.id === outputId
  })

  if (isLastOutput) {
    await assertNoPendingJobUsesRecord({ recordId, outputId })
    await cancelToolsForRecords({ recordIds: [recordId] })
  }

  return withLock(recordId, async () => {
    const record = await getImage(recordId)

    if (!record) {
      return 'not_found'
    }

    if (isImageActive(record)) {
      return 'active'
    }

    const output = record.outputs.find((item) => {
      return item.id === outputId
    })

    if (!output) {
      return 'not_found'
    }

    await assertNoPendingJobUsesRecord({ recordId, outputId })

    const outputs = record.outputs.filter((item) => {
      return item.id !== outputId
    })

    if (outputs.length === 0) {
      await assertNoBlockingToolsForRecords({ recordIds: [recordId] })
    }

    // Save first, unlink second. A crash leaves an orphan file, never a broken record.
    await saveImage({ ...record, outputs })
    await removeImageOutputFile(output)
    await removeThumbsForRefs(imageMediaRefs({ ...record, outputs: [output] }))

    if (outputs.length === 0) {
      await deleteImageFiles(record.id)

      await deleteRecordCascade({
        recordId: record.id,
        refs: imageMediaRefs(record),
        uploadIds: record.input.references,
      })
    }

    return 'deleted'
  })
}

/**
 * Attached mask runs that wrote into one source record.
 */
async function attachedImagesOf(recordId: string): Promise<ImageRecord[]> {
  const records = await listImages()

  return records.filter((record) => {
    return record.attachedTo?.recordId === recordId
  })
}

/**
 * Drops the media of a deleted mask version.
 * The record and its cost stay, so spend and billing do not change.
 */
export async function discardAttachedImage(generationId: string): Promise<void> {
  const initial = await getImage(generationId)

  if (isNil(initial) || isNil(initial.attachedTo)) {
    return
  }

  await cancelToolsForRecords({ recordIds: [generationId] })

  await withLock(generationId, async () => {
    const record = await getImage(generationId)

    if (isNil(record) || isNil(record.attachedTo)) {
      return
    }

    await assertNoBlockingToolsForRecords({ recordIds: [generationId] })

    await saveImage({ ...record, outputs: [], status: 'cancelled' })

    await Promise.all(
      record.outputs.map((output) => {
        return removeImageOutputFile(output)
      }),
    )

    await removeThumbsForRefs(imageMediaRefs(record))
  })
}

/**
 * Deletes a record and its files. A running record is refused.
 * Active or unconfirmed tool children are cancelled and awaited first.
 */
export async function deleteImage(id: string): Promise<DeleteImageResult> {
  const initial = await getImage(id)

  if (!initial) {
    return 'not_found'
  }

  if (isImageActive(initial)) {
    return 'active'
  }

  await assertNoPendingJobUsesRecord({ recordId: id })

  const attached = await attachedImagesOf(id)

  const recordIds = [
    id,
    ...attached.map((child) => {
      return child.id
    }),
  ]

  await cancelToolsForRecords({ recordIds })

  return withLock(id, async () => {
    const record = await getImage(id)

    if (!record) {
      return 'not_found'
    }

    if (isImageActive(record)) {
      return 'active'
    }

    await assertNoPendingJobUsesRecord({ recordId: id })

    const currentAttached = await attachedImagesOf(id)

    const currentIds = [
      id,
      ...currentAttached.map((child) => {
        return child.id
      }),
    ]

    await assertNoBlockingToolsForRecords({ recordIds: currentIds })

    cancelScheduledImageSubmit(id)
    await deleteImageFiles(id)

    await deleteRecordCascade({
      recordId: id,
      refs: imageMediaRefs(record),
      uploadIds: [...maskUploadIds(record.input), ...(await uploadIdsForSourceRecord(id))],
    })

    for (const child of currentAttached) {
      cancelScheduledImageSubmit(child.id)
      await deleteImageFiles(child.id)

      await deleteRecordCascade({
        recordId: child.id,
        refs: imageMediaRefs(child),
        uploadIds: [...maskUploadIds(child.input), ...(await uploadIdsForSourceRecord(child.id))],
      })
    }

    return 'deleted'
  })
}

/** Removes a record only while its submit is still inside the grace window. */
export async function cancelImage(id: string): Promise<CancelImageResult> {
  return withLock(id, async () => {
    const record = await getImage(id)

    if (!record) {
      return 'not_found'
    }

    const isGrace = record.status === 'submitting' && record.submit?.stage === 'grace'

    if (!isGrace) {
      return 'not_grace'
    }

    cancelScheduledImageSubmit(id)
    await deleteImageFiles(id)

    return 'cancelled'
  })
}
