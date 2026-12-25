import { isNil, sumBy, uniqBy } from 'lodash-es'

import { trackKindFor } from './edits'
import {
  EDITOR_ID_MAX_CHARS,
  EDITOR_PROJECT_CUES_MAX,
  EDITOR_PROJECT_MAX_BYTES,
  EDITOR_PROJECT_MAX_SEC,
} from './limits'
import { projectBytes } from './project-size'
import { projectDurationSec, trackOf } from './timeline-math'
import type { EditorProject } from './types'

const MINUTE_SEC = 60

/** Clips and tracks that contradict each other. The editor never makes these. */
function structureProblem(project: EditorProject): string | null {
  const { clips, tracks } = project

  if (uniqBy(clips, 'id').length < clips.length || uniqBy(tracks, 'id').length < tracks.length) {
    return 'Two clips or tracks have the same id'
  }

  const hasLongId = [...clips, ...tracks].some(({ id }) => {
    return id.length > EDITOR_ID_MAX_CHARS
  })

  if (hasLongId) {
    return 'A clip or track has an id that is too long'
  }

  const lost = clips.find((clip) => {
    return trackOf(project, clip)?.kind !== trackKindFor(clip.kind)
  })

  if (!isNil(lost)) {
    return 'A clip has no fitting track'
  }

  return null
}

interface SizeLimit {
  max: number
  measure: (project: EditorProject) => number
  problem: string
}

function cueCount(project: EditorProject): number {
  return sumBy(project.clips, (clip) => {
    return clip.title?.cues.length ?? 0
  })
}

const SIZE_LIMITS: SizeLimit[] = [
  {
    max: EDITOR_PROJECT_MAX_SEC,
    measure: projectDurationSec,
    problem: `A project can be ${EDITOR_PROJECT_MAX_SEC / MINUTE_SEC} minutes long`,
  },
  {
    max: EDITOR_PROJECT_CUES_MAX,
    measure: cueCount,
    problem: `A project holds up to ${EDITOR_PROJECT_CUES_MAX} captions`,
  },
  {
    max: EDITOR_PROJECT_MAX_BYTES,
    measure: projectBytes,
    problem: 'This project has too much text or too many points',
  },
]

/** Why a project is too large to store or render, or null. */
export function sizeProblem(project: EditorProject): string | null {
  const passed = SIZE_LIMITS.find(({ max, measure }) => {
    return measure(project) > max
  })

  return passed?.problem ?? null
}

/**
 * Why an edit is refused, or null. An old project may be past a limit already. It can get
 * smaller in steps, but nothing that is too large may grow.
 */
export function growthProblem(before: EditorProject, after: EditorProject): string | null {
  const passed = SIZE_LIMITS.find(({ max, measure }) => {
    const size = measure(after)

    return size > max && size > measure(before)
  })

  return passed?.problem ?? null
}

/** Why the server refuses to store or render a project, or null. */
export function projectProblem(project: EditorProject): string | null {
  return structureProblem(project) ?? sizeProblem(project)
}
