'use client'

import { useEffect } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { UploadItem } from '@/core/schemas/upload-item'
import { plural } from '@/core/text'
import { useSceneBuilderStore } from '@/features/shared/scene-builder-store'
import {
  returnHandoffs,
  takeHandoffs,
  useTimelineHandoff,
  type WaitingItem,
} from '@/features/shared/timeline-handoff'
import { fetchUploads } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'

import { addUpload, openProjectId, ProjectChangedError } from './new-items'
import { outputUpload } from './output-upload'

/** The items were meant for the project that was open. Adding them here needs a yes. */
function offerRest(items: WaitingItem[]): void {
  toast.info(`${plural(items.length, 'item')} not added, because another project is open now`, {
    action: {
      label: 'Add here',
      onClick: () => {
        returnHandoffs(items)
      },
    },
  })
}

/** The file is gone, but the scene it came from can make it again. */
class FileGoneError extends Error {}

async function uploadOf(item: WaitingItem): Promise<UploadItem> {
  if (!('uploadId' in item)) {
    return outputUpload(item)
  }

  const [upload] = await fetchUploads({ ids: [item.uploadId] })

  if (isNil(upload) || upload.missing === true) {
    throw new FileGoneError('The file is missing')
  }

  return upload
}

/** Opens the scene of a missing file. False when there is none, or its project is not open. */
function reopened(item: WaitingItem, projectId: string | undefined): boolean {
  if (!('uploadId' in item) || isNil(item.reopen) || openProjectId() !== projectId) {
    return false
  }

  useSceneBuilderStore.getState().open(item.reopen)

  return true
}

async function addWaiting(): Promise<void> {
  const items = takeHandoffs()
  const projectId = openProjectId()

  for (const [index, item] of items.entries()) {
    try {
      const upload = await uploadOf(item)

      await addUpload({ ...upload, originalName: item.label }, { projectId })
    } catch (error) {
      if (error instanceof ProjectChangedError) {
        offerRest(items.slice(index))

        return
      }

      if (error instanceof FileGoneError && reopened(item, projectId)) {
        continue
      }

      toastError(error, 'Could not add this item')
    }
  }
}

/** Adds what "Add to Timeline" sent, once a project is open. */
export function useHandoffs(hasProject: boolean): void {
  const isWaiting = useTimelineHandoff((state) => {
    return !isEmpty(state.waiting)
  })

  useEffect(() => {
    if (hasProject && isWaiting) {
      void addWaiting()
    }
  }, [hasProject, isWaiting])
}
