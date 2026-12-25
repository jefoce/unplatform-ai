import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { maskUploadIds } from '@/core/mask/areas'
import { inputIds } from '@/core/submit-state'

import { projectsUsing } from '../editor/source-uses'
import { listAllGenerations } from '../repos/generations'
import { listAllImages } from '../repos/images'
import { getUpload } from '../repos/uploads'
import { removeUpload } from './uploads'

/**
 * True while any video or image record still lists the upload as input.
 * Throws when a record cannot be read, since that one may use it.
 */
export async function isUploadReferenced(id: string): Promise<boolean> {
  const generations = await listAllGenerations()

  if (
    generations.some((record) => {
      return inputIds(record.input).includes(id)
    })
  ) {
    return true
  }

  const images = await listAllImages()

  return images.some((record) => {
    return maskUploadIds(record.input).includes(id)
  })
}

/** A project that can not be read may use it too. */
async function isOnTimeline(id: string): Promise<boolean> {
  const { projects, isComplete } = await projectsUsing({ uploadIds: [id], recordIds: [] })

  return !isComplete || !isEmpty(projects)
}

async function removeWhenUnused(id: string): Promise<void> {
  if ((await isUploadReferenced(id)) || (await isOnTimeline(id))) {
    return
  }

  const upload = await getUpload(id)

  if (!isNil(upload)) {
    await removeUpload(id)
  }
}

/**
 * Deletes uploads that no remaining record and no timeline project uses. Best effort per id.
 * An upload stays when nobody can tell whether it is used. It is still in the uploads list.
 */
export async function removeUnreferencedUploads(ids: readonly string[]): Promise<void> {
  for (const id of new Set(ids)) {
    try {
      await removeWhenUnused(id)
    } catch (error) {
      console.warn('[unplatform-ai] upload cleanup failed', id, error)
    }
  }
}
