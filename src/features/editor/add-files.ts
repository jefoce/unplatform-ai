import { MEDIA_KINDS } from '@/core/media/media-types'
import type { UploadItem } from '@/core/schemas/upload-item'
import { linkDroppedPaths } from '@/features/shared/link-dropped'
import { uploadFiles } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'

import { addUpload } from './new-items'
import { openedProjectId } from './open-project'

/** Dropped things go to the end of their track, in the project that was open at that moment. */
async function addDropped(load: () => Promise<UploadItem[]>): Promise<void> {
  try {
    // The first drop may come before a project is open.
    const projectId = await openedProjectId()

    for (const upload of await load()) {
      await addUpload(upload, { projectId })
    }
  } catch (error) {
    toastError(error, 'Could not add these files')
  }
}

/** Files dropped or pasted anywhere on the tab. */
export function addFilesToTimeline(files: File[]): Promise<void> {
  return addDropped(() => {
    return uploadFiles(files)
  })
}

/** The desktop app gets paths instead of files, and links them without a copy. */
export function addPathsToTimeline(paths: string[]): Promise<void> {
  return addDropped(() => {
    return linkDroppedPaths({ paths, kinds: MEDIA_KINDS })
  })
}
