import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'
import { create } from 'zustand'

import type { EditorProject } from '@/core/editor/types'
import { messageOf } from '@/core/errors'
import { plural } from '@/core/text'
import { fetchEditorProject, fetchEditorProjects } from '@/lib/api/editor'
import { toastError } from '@/lib/notify'

import { useEditorStore } from './editor-store'
import { askToDiscard, switchProject } from './leave-question'
import { useMissing } from './missing-store'
import { emptyProject } from './new-items'
import { usePlaybackStore } from './playback-store'
import { discardUnsaved, followProject, saveNow } from './project-saver'

/** `problem` says why no project could be opened. Null while one is open or on its way. */
interface OpeningState {
  problem: string | null
}

export const useOpening = create<OpeningState>(() => {
  return { problem: null }
})

function reportFailure(error: unknown): void {
  if (isNil(useEditorStore.getState().project)) {
    useOpening.setState({ problem: messageOf(error) })
  } else {
    toastError(error)
  }
}

/**
 * The open project goes out of memory, so its last change must be on disk first.
 * Asked right before that moment: the person can edit until then, also during this question.
 */
async function canLeave(): Promise<boolean> {
  for (;;) {
    const { project } = useEditorStore.getState()

    if (isNil(project)) {
      return true
    }

    // The page tells the saver about an edit a moment later.
    followProject(project)

    const isFree = (await saveNow()) || (await askToDiscard(project))

    if (!isFree) {
      return false
    }

    if (useEditorStore.getState().project === project) {
      return true
    }
  }
}

/** Puts another project on screen. What is still unsaved here has been given up by the person. */
function show(project: EditorProject, missingRefs: string[]): void {
  const { project: old, load } = useEditorStore.getState()

  if (!isNil(old)) {
    discardUnsaved(old)
  }

  usePlaybackStore.getState().setTime(0)
  useMissing.setState({ refs: missingRefs, relinking: null })
  useOpening.setState({ problem: null })
  load(project)
}

export function createProject(): Promise<void> {
  return switchProject(async (isCurrent) => {
    if ((await canLeave()) && isCurrent()) {
      show(emptyProject(), [])
    }
  })
}

async function loadProject(id: string, isCurrent: () => boolean): Promise<void> {
  const { project, missingRefs } = await fetchEditorProject(id)

  // A click on something else during the load or the question wins.
  if (!isCurrent() || !(await canLeave()) || !isCurrent()) {
    return
  }

  show(project, missingRefs)

  if (!isEmpty(missingRefs)) {
    toast.error(`Missing: ${plural(missingRefs.length, 'file')}. Click a red clip to relink it`)
  }
}

/** Runs a switch that may fail. The failure of an older one is of no interest any more. */
function tryToOpen(run: (isCurrent: () => boolean) => Promise<void>): Promise<void> {
  return switchProject(async (isCurrent) => {
    try {
      await run(isCurrent)
    } catch (error) {
      if (isCurrent()) {
        reportFailure(error)
      }
    }
  })
}

export function openProject(id: string): Promise<void> {
  return tryToOpen((isCurrent) => {
    return loadProject(id, isCurrent)
  })
}

/** Opens the project from the address, else the last one, else a new one. */
export function openFirstProject(): Promise<void> {
  const wanted = new URLSearchParams(window.location.search).get('project')

  useOpening.setState({ problem: null })

  return tryToOpen(async (isCurrent) => {
    const id = wanted ?? (await fetchEditorProjects())[0]?.id

    if (!isCurrent()) {
      return
    }

    if (isNil(id)) {
      show(emptyProject(), [])
    } else {
      await loadProject(id, isCurrent)
    }
  })
}

/** Id of the open project. While the tab still starts, it waits for the first one. */
export function openedProjectId(): Promise<string> {
  return new Promise((resolve, reject) => {
    const stops: (() => void)[] = []

    const check = (): void => {
      const { project } = useEditorStore.getState()
      const { problem } = useOpening.getState()

      if (isNil(project) && isNil(problem)) {
        return
      }

      for (const stop of stops) {
        stop()
      }

      if (isNil(project)) {
        reject(new Error('No project is open'))
      } else {
        resolve(project.id)
      }
    }

    stops.push(useEditorStore.subscribe(check), useOpening.subscribe(check))
    check()
  })
}
