import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import type { UploadItem } from '@/core/schemas/upload-item'

import { readEditStack } from '../repos/edit-stacks'

export interface LinkedVersionParams {
  recordId: string
  upload: UploadItem
}

/**
 * Version a record output link points at when the upload carries no ref.
 * Falls back to the cover, then the root, so the run never becomes a card.
 */
export async function linkedVersionOf(params: LinkedVersionParams): Promise<string | null> {
  const { recordId, upload } = params
  const stack = await readEditStack(recordId)

  if (isNil(stack)) {
    return null
  }

  let fileName: string | null = null

  if (isNonEmptyString(upload.target)) {
    fileName = path.basename(upload.target)
  }

  const pinned = stack.versions.find((version) => {
    return version.status === 'completed' && fileName === path.basename(version.file)
  })

  if (!isNil(pinned)) {
    return pinned.id
  }

  const cover = stack.versions.find((version) => {
    return version.id === stack.coverId && version.status === 'completed'
  })

  if (!isNil(cover)) {
    return cover.id
  }

  const root = stack.versions.find((version) => {
    return isNil(version.parentId)
  })

  if (isNil(root)) {
    return null
  }

  return root.id
}
