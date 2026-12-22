import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { maskUploadIds } from '@/core/mask/areas'
import { type ImageOutput, type ImageRecord, isImageActive } from '@/core/schemas/image-record'
import { canStopLocalImage } from '@/core/submit-state'

import { cancelScheduledImageSubmit } from '../jobs/image-submit-queue'
import { deleteRecordCascade, imageMediaRefs } from '../jobs/record-cascade'
import { assertNoPendingJobUsesRecord } from '../jobs/record-delete-guard'
import { assertNoBlockingToolsForRecords, cancelToolsForRecords } from '../jobs/tool-queue'
import { removeThumbsForRefs } from '../media/thumb-cleanup'
import { cancelCustomImageJobsOf } from '../providers/custom/image-jobs'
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
 * The record and every mask run attached to it, read fresh.
 */
async function recordFamilyOf(record: ImageRecord): Promise<ImageRecord[]> {
  return [record, ...(await attachedImagesOf(record.id))]
}

function idsOf(records: readonly ImageRecord[]): string[] {
  return records.map((record) => {
    return record.id
  })
}

/**
 * Removes a record, its mask runs and their private uploads.
 * The one way a whole record goes, for the record, batch and last-output deletes.
 * Call it under the record lock, after `cancelToolsForRecords` for the same family.
 */
async function removeRecordFamily(record: ImageRecord): Promise<void> {
  await assertNoPendingJobUsesRecord({ recordId: record.id })

  // A mask run can attach while the tools were stopping, so the family is read again.
  const family = await recordFamilyOf(record)

  await assertNoBlockingToolsForRecords({ recordIds: idsOf(family) })

  for (const member of family) {
    const uploadIds = [
      ...maskUploadIds(member.input),
      ...(await uploadIdsForSourceRecord(member.id)),
    ]

    cancelScheduledImageSubmit(member.id)
    await deleteImageFiles(member.id)
    await deleteRecordCascade({ recordId: member.id, refs: imageMediaRefs(member), uploadIds })
  }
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
    await cancelToolsForRecords({ recordIds: idsOf(await recordFamilyOf(initial)) })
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

    if (isEmpty(outputs)) {
      await removeRecordFamily(record)

      return 'deleted'
    }

    // Save first, unlink second. A crash leaves an orphan file, never a broken record.
    await saveImage({ ...record, outputs })
    await removeImageOutputFile(output)
    await removeThumbsForRefs(imageMediaRefs({ ...record, outputs: [output] }))

    return 'deleted'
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
  return withLock(id, async () => {
    const record = await getImage(id)

    if (!record) {
      return 'not_found'
    }

    if (isImageActive(record)) {
      return 'active'
    }

    await assertNoPendingJobUsesRecord({ recordId: id })

    await cancelToolsForRecords({ recordIds: idsOf(await recordFamilyOf(record)) })
    await removeRecordFamily(record)

    return 'deleted'
  })
}

/** Removes a record only while its submit is still inside the grace window. */
export async function cancelImage(id: string): Promise<CancelImageResult> {
  const current = await getImage(id)

  // Outside the record lock: the run itself writes the record when it stops.
  if (!isNil(current) && canStopLocalImage(current) && (await cancelCustomImageJobsOf(id))) {
    return 'cancelled'
  }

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
