'use client'

import { useEffect } from 'react'
import { isEmpty } from 'lodash-es'
import { toast } from 'sonner'

import { plural } from '@/core/text'
import {
  returnHandoffs,
  takeHandoffs,
  type TimelineHandoff,
  useTimelineHandoff,
} from '@/features/shared/timeline-handoff'
import { toastError } from '@/lib/notify'

import { addUpload, openProjectId, ProjectChangedError } from './new-items'
import { outputUpload } from './output-upload'

/** The items were meant for the project that was open. Adding them here needs a yes. */
function offerRest(items: TimelineHandoff[]): void {
  toast.info(`${plural(items.length, 'item')} not added, because another project is open now`, {
    action: {
      label: 'Add here',
      onClick: () => {
        returnHandoffs(items)
      },
    },
  })
}

async function addWaiting(): Promise<void> {
  const items = takeHandoffs()
  const projectId = openProjectId()

  for (const [index, item] of items.entries()) {
    try {
      const upload = await outputUpload(item)

      await addUpload({ ...upload, originalName: item.label }, { projectId })
    } catch (error) {
      if (error instanceof ProjectChangedError) {
        offerRest(items.slice(index))

        return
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
