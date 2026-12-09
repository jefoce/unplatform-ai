import 'server-only'

import path from 'node:path'

import type { ImageRecord } from '@/core/schemas/image-record'

import { removeThumbsForRefs } from '../media/thumb-cleanup'
import { downloadPaths } from '../paths'
import { removeUnreferencedUploads } from '../services/upload-cleanup'
import { deleteToolsForRecord } from './tool-delete'

/**
 * Media refs whose cached thumbs belong to one generation record.
 */
export function videoMediaRefs(recordId: string): string[] {
  const paths = downloadPaths(recordId)

  return [`videos/${path.basename(paths.video)}`, `videos/${path.basename(paths.preview)}`]
}

/**
 * Media refs whose cached thumbs belong to one image record.
 */
export function imageMediaRefs(record: ImageRecord): string[] {
  return record.outputs.flatMap((output) => {
    if (output.status !== 'saved') {
      return []
    }

    return [`images/${path.basename(output.file)}`]
  })
}

interface RecordCascadeParams {
  recordId: string
  refs: readonly string[]
  uploadIds: readonly string[]
}

/**
 * Cleans everything that belongs to a just-deleted record.
 * Tools go first so an upload held only by a tool record can then be freed.
 */
export async function deleteRecordCascade(params: RecordCascadeParams): Promise<void> {
  const { recordId, refs, uploadIds } = params

  await Promise.all([deleteToolsForRecord(recordId), removeThumbsForRefs(refs)])
  await removeUnreferencedUploads(uploadIds)
}
