import { compact, isEmpty, isNil, minBy, range } from 'lodash-es'

import { trackKindFor } from './edits'
import { EDITOR_CLIPS_MAX } from './limits'
import { clipEndFrame, projectFrames } from './timeline-math'
import { type EditorClip, type EditorProject } from './types'

interface ClipGroup {
  moving: EditorClip[]
  resting: EditorClip[]
}

/** True when a group shifted by some frames covers nothing that stays. */
function isFree(group: ClipGroup, frames: number): boolean {
  return group.moving.every((clip) => {
    const from = clip.startFrame + frames
    const to = from + clip.durationFrames

    return (
      from >= 0 &&
      group.resting.every((other) => {
        return (
          other.trackId !== clip.trackId || other.startFrame >= to || clipEndFrame(other) <= from
        )
      })
    )
  })
}

/** Free shift closest to the wanted one. Only places next to an edge can be the answer. */
function freeShift(group: ClipGroup, wanted: number): number | null {
  const edges = group.moving.flatMap((clip) => {
    const others = group.resting.filter((other) => {
      return other.trackId === clip.trackId
    })

    return [
      -clip.startFrame,
      ...others.flatMap((other) => {
        return [
          clipEndFrame(other) - clip.startFrame,
          other.startFrame - clip.durationFrames - clip.startFrame,
        ]
      }),
    ]
  })

  const free = [wanted, ...edges].filter((frames) => {
    return isFree(group, frames)
  })

  return (
    minBy(free, (frames) => {
      return Math.abs(frames - wanted)
    }) ?? null
  )
}

function groupOf(project: EditorProject, ids: readonly string[]): ClipGroup {
  return {
    moving: project.clips.filter((clip) => {
      return ids.includes(clip.id)
    }),
    resting: project.clips.filter((clip) => {
      return !ids.includes(clip.id)
    }),
  }
}

interface MoveGroupParams {
  project: EditorProject
  ids: readonly string[]
  frames: number
}

/** Moves several clips together in time. They keep their tracks and distances. */
export function moveGroup(params: MoveGroupParams): EditorProject {
  const { project, ids } = params
  const group = groupOf(project, ids)
  const frames = freeShift(group, Math.round(params.frames))

  if (isNil(frames) || frames === 0 || isEmpty(group.moving)) {
    return project
  }

  const clips = project.clips.map((clip) => {
    if (!ids.includes(clip.id)) {
      return clip
    }

    return { ...clip, startFrame: clip.startFrame + frames }
  })

  return { ...project, clips }
}

interface PasteParams {
  project: EditorProject
  clips: readonly EditorClip[]
  frame: number
  newId: () => string
}

export interface PasteResult {
  project: EditorProject
  ids: string[]
}

/** Track with the same name, else the first of its kind. Another project may have fewer. */
function pasteTrack(project: EditorProject, clip: EditorClip): string | null {
  const own = project.tracks.filter((track) => {
    return track.kind === trackKindFor(clip.kind)
  })

  const same = own.find((track) => {
    return track.id === clip.trackId
  })

  return (same ?? own[0])?.id ?? null
}

/** Puts copies at a frame, or at the next place where all of them fit. */
export function pasteClips(params: PasteParams): PasteResult {
  const { project, clips, frame, newId } = params

  const start = Math.min(
    ...clips.map((clip) => {
      return clip.startFrame
    }),
  )

  if (isEmpty(clips) || project.clips.length + clips.length > EDITOR_CLIPS_MAX) {
    return { project, ids: [] }
  }

  const copies = compact(
    clips.map((clip) => {
      const trackId = pasteTrack(project, clip)

      if (isNil(trackId)) {
        return null
      }

      return { ...clip, id: newId(), trackId, startFrame: clip.startFrame - start + frame }
    }),
  )

  const group = { moving: copies, resting: project.clips }

  // Never earlier than asked, and the end of the project is always free.
  const forward = range(0, 1).concat(
    copies.flatMap((clip) => {
      return project.clips.map((other) => {
        return clipEndFrame(other) - clip.startFrame
      })
    }),
    projectFrames(project),
  )

  const shift = minBy(
    forward.filter((frames) => {
      return frames >= 0 && isFree(group, frames)
    }),
  )

  const placed = copies.map((clip) => {
    return { ...clip, startFrame: clip.startFrame + (shift ?? 0) }
  })

  return {
    project: { ...project, clips: [...project.clips, ...placed] },
    ids: placed.map((clip) => {
      return clip.id
    }),
  }
}
