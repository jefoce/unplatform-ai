import { isEmpty } from 'lodash-es'

import type { SourceQuery, SourceUses } from '@/core/editor/api'

import { fetchTimelineUses } from './api/editor'

/** Longer lists of projects would only hide the question. */
const NAMES_MAX = 3

function noteOf(projects: string[]): string {
  const shown = projects.slice(0, NAMES_MAX).join(', ')
  const rest = projects.length - NAMES_MAX

  if (rest > 0) {
    return `Used in the timeline projects ${shown} and ${rest} more. The clips there will be missing.`
  }

  if (projects.length === 1) {
    return `Used in the timeline project ${shown}. The clip there will be missing.`
  }

  return `Used in the timeline projects ${shown}. The clips there will be missing.`
}

/** A dialog that comes late feels broken, so a slow answer is not waited for. */
const WAIT_MS = 800

const UNKNOWN: SourceUses = { projects: [], isComplete: false }

async function usesInTime(query: SourceQuery): Promise<SourceUses> {
  const late = new Promise<SourceUses>((resolve) => {
    setTimeout(resolve, WAIT_MS, UNKNOWN)
  })

  // The note only helps. Without an answer the delete still has to work.
  const asked = fetchTimelineUses(query).catch(() => {
    return UNKNOWN
  })

  return Promise.race([asked, late])
}

/** Question of a delete dialog, with the timeline projects that would lose a clip. */
export async function withTimelineNote(message: string, query: SourceQuery): Promise<string> {
  const { projects, isComplete } = await usesInTime(query)

  if (!isEmpty(projects)) {
    return `${message} ${noteOf(projects)}`
  }

  if (!isComplete) {
    return `${message} Could not check whether a timeline project uses it.`
  }

  return message
}
