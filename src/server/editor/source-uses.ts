import 'server-only'

import { isEmpty, isNil, map } from 'lodash-es'

import type { SourceQuery, SourceUses } from '@/core/editor/api'
import type { UploadItem } from '@/core/schemas/upload-item'

import { listUploads } from '../repos/uploads'
import { scanProjects } from './projects'

/** The timeline reads the original file, so a clip breaks when that file goes. */
function dependsOnOriginal(upload: UploadItem): boolean {
  return upload.source === 'link' && upload.linkMode !== 'copy' && upload.linkMode !== 'hardlink'
}

/** A link that breaks with one of the deleted records. */
function isAffected(upload: UploadItem, query: SourceQuery): boolean {
  return (
    !isNil(upload.sourceRecordId) &&
    query.recordIds.includes(upload.sourceRecordId) &&
    dependsOnOriginal(upload)
  )
}

/** The projects that lose a clip when these items are deleted. */
export async function projectsUsing(query: SourceQuery): Promise<SourceUses> {
  const affected = (await listUploads()).filter((upload) => {
    return isAffected(upload, query)
  })

  // Asked uploads count without the list, so a list that could not be read hides no use.
  const refs = new Set(
    [...query.uploadIds, ...map(affected, 'id')].map((id) => {
      return `uploads/${id}`
    }),
  )

  if (isEmpty(refs)) {
    return { projects: [], isComplete: true }
  }

  const { found, unreadable } = await scanProjects((project) => {
    const isUsed = project.clips.some((clip) => {
      return refs.has(clip.sourceRef)
    })

    const name = isUsed ? project.name : null

    return name
  })

  return { projects: found, isComplete: unreadable === 0 }
}
