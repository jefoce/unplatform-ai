import { isNil } from 'lodash-es'

import type { EditorProject } from '@/core/editor/types'
import { confirmAction } from '@/ui/confirm'

import { holdUnsaved, releaseUnsaved } from './project-saver'

/** One wish to see another project. Slow answers of older ones change nothing any more. */
type ProjectSwitch = symbol

/** The newest switch while it is under way. Only this one counts. */
let current: ProjectSwitch | null = null

/** Open questions by the version they are about, so two switches share one. */
const questions = new Map<EditorProject, Promise<boolean>>()

/** Versions given up for the current switch. They stay off the disk until it has ended. */
const givenUp = new Set<EditorProject>()

/** Ends the current switch. What was given up for it and is still open gets saved after all. */
function endSwitch(): void {
  current = null

  for (const project of givenUp) {
    releaseUnsaved(project)
  }

  givenUp.clear()
}

/** Runs a switch to another project. It replaces an older one that is still under way. */
export async function switchProject(
  run: (isCurrent: () => boolean) => Promise<void>,
): Promise<void> {
  const own: ProjectSwitch = Symbol('switch')

  const isCurrent = (): boolean => {
    return current === own
  }

  current = own

  try {
    await run(isCurrent)
  } finally {
    if (isCurrent()) {
      endSwitch()
    }
  }
}

async function ask(project: EditorProject): Promise<boolean> {
  if (!(await holdUnsaved(project))) {
    releaseUnsaved(project)

    return true
  }

  const shouldDiscard = await confirmAction({
    title: 'The last changes are not saved',
    message: 'The app could not write the project. Stay here and it will keep trying.',
    cancelLabel: 'Stay',
    confirmLabel: 'Discard changes',
    tone: 'danger',
  })

  if (shouldDiscard && !isNil(current)) {
    givenUp.add(project)

    return true
  }

  releaseUnsaved(project)

  // Staying is meant for every switch that was started before the answer.
  if (!shouldDiscard) {
    endSwitch()
  }

  return shouldDiscard
}

/** True when this version may go: the person gives it up, or it has been saved meanwhile. */
export async function askToDiscard(project: EditorProject): Promise<boolean> {
  if (givenUp.has(project)) {
    return true
  }

  const answer = questions.get(project) ?? ask(project)

  questions.set(project, answer)

  try {
    return await answer
  } finally {
    questions.delete(project)
  }
}
