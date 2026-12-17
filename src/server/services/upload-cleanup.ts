import 'server-only'

import { isNil } from 'lodash-es'

import { maskUploadIds } from '@/core/mask/areas'
import { inputIds } from '@/core/submit-state'

import { listGenerations } from '../repos/generations'
import { listImages } from '../repos/images'
import { getUpload } from '../repos/uploads'
import { removeUpload } from './uploads'

/**
 * True while any video or image record still lists the upload as input.
 */
export async function isUploadReferenced(id: string): Promise<boolean> {
  const generations = await listGenerations()

  if (
    generations.some((record) => {
      return inputIds(record.input).includes(id)
    })
  ) {
    return true
  }

  const images = await listImages()

  return images.some((record) => {
    return maskUploadIds(record.input).includes(id)
  })
}

/**
 * Deletes uploads no remaining record references. Best effort per id.
 */
export async function removeUnreferencedUploads(ids: readonly string[]): Promise<void> {
  for (const id of new Set(ids)) {
    if (isNil(id) || (await isUploadReferenced(id))) {
      continue
    }

    const upload = await getUpload(id)

    if (isNil(upload)) {
      continue
    }

    try {
      await removeUpload(id)
    } catch (error) {
      console.warn('[unplatform-ai] upload cleanup failed', id, error)
    }
  }
}
