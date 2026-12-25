import { isNil, some } from 'lodash-es'

import type { EditorSourceInfo } from './api'
import { replaceClip } from './edits'
import { findClip } from './timeline-math'
import type { EditorClip, EditorClipKind, EditorProject } from './types'

type ClipGrade = Pick<EditorClip, 'grade' | 'gradeVersionId'>

/** A finished file has the colors of its grade already. A second grade would add them again. */
export interface SourceGrade extends ClipGrade {
  isFinished: boolean
}

/** True when the person changed the grade of a clip. No other version replaces it then. */
export function hasOwnGrade(clip: EditorClip): boolean {
  return !isNil(clip.grade) && isNil(clip.gradeVersionId)
}

/** Grade of a clip after its file changed. Settings of the person stay, copied ones do not. */
function gradeAfter(clip: EditorClip, next: SourceGrade): ClipGrade {
  if (clip.kind === 'audio' || next.isFinished) {
    return { grade: null, gradeVersionId: null }
  }

  if (hasOwnGrade(clip)) {
    return { grade: clip.grade, gradeVersionId: null }
  }

  return { grade: next.grade, gradeVersionId: next.gradeVersionId }
}

interface SwapSourceParams {
  project: EditorProject
  clipId: string

  /** Source the new file was made from. Another one means that the clip moved on. */
  fromRef: string
  toRef: string
  info: EditorSourceInfo

  /** Left out when a tool changed the file. The clip then keeps the grade it has. */
  grade?: SourceGrade
}

/**
 * Puts another version of the same file into a clip. Place, trim and effects stay.
 * A clip that is gone or shows something else is left alone.
 */
export function swapSource(params: SwapSourceParams): EditorProject {
  const { project, clipId, fromRef, toRef, info } = params
  const clip = findClip(project, clipId)

  if (clip?.sourceRef !== fromRef) {
    return project
  }

  const { width, height } = info
  const hasAudio = clip.hasAudio && info.hasAudio
  // The grade stays, but it no longer belongs to the version on show.
  let next: EditorClip = { ...clip, sourceRef: toRef, hasAudio, gradeVersionId: null }

  if (!isNil(params.grade)) {
    next = { ...next, ...gradeAfter(clip, params.grade) }
  }

  if (!isNil(width) && !isNil(height)) {
    next.sourceSize = { width, height }
  }

  if (clip.kind === 'video' && !isNil(info.durationSec)) {
    // A tool can drop the last frame. The clip must not ask for more than there is.
    const restSec = (info.durationSec - clip.sourceInSec) / clip.speed
    const restFrames = Math.max(1, Math.floor(restSec * project.fps + 0.001))

    next.sourceDurationSec = info.durationSec
    next.durationFrames = Math.min(clip.durationFrames, restFrames)
  }

  return replaceClip(project, next)
}

interface RelinkParams {
  project: EditorProject
  fromRef: string
  toRef: string
  info: EditorSourceInfo
  kind: EditorClipKind
  label: string
  grade: SourceGrade
}

interface RelinkResult {
  project: EditorProject

  /** The new file ends before a clip does. */
  isShorter: boolean
}

/** The part a clip plays, moved into a file that may be shorter. */
function fitSource(clip: EditorClip, params: RelinkParams): EditorClip {
  const { project, info } = params
  const { durationSec } = info

  if (clip.kind === 'image' || isNil(durationSec)) {
    return clip
  }

  const neededSec = (clip.durationFrames / project.fps) * clip.speed
  // Moving the start back keeps the length where it can.
  const latestStart = Math.max(0, durationSec - neededSec)
  const sourceInSec = Math.min(clip.sourceInSec, latestStart)
  const restSec = (durationSec - sourceInSec) / clip.speed
  const restFrames = Math.max(1, Math.floor(restSec * project.fps + 0.001))

  return {
    ...clip,
    sourceInSec,
    sourceDurationSec: durationSec,
    durationFrames: Math.min(clip.durationFrames, restFrames),
  }
}

/**
 * A plain file mostly is the missing one, found again. So the clip keeps its colors, and they
 * belong to the clip from now on.
 */
function relinkedGrade(clip: EditorClip, next: SourceGrade): ClipGrade {
  if (isNil(next.grade) && !next.isFinished) {
    return { grade: clip.grade, gradeVersionId: null }
  }

  return gradeAfter(clip, next)
}

/** Puts another file into every clip of a missing one. Null for a file of another kind. */
export function relinkSource(params: RelinkParams): RelinkResult | null {
  const { fromRef, toRef, info, kind, label, grade } = params
  const { width, height } = info

  const used = params.project.clips.filter((clip) => {
    return clip.sourceRef === fromRef
  })

  // The sound of a video can live in a clip of its own, and a video file has that too.
  const canUse = used.every((clip) => {
    return clip.kind === kind || (clip.kind === 'audio' && info.hasAudio)
  })

  if (!canUse || !some(used)) {
    return null
  }

  let { project } = params
  let isShorter = false

  for (const clip of used) {
    const next = { ...fitSource(clip, params) }

    if (clip.kind !== 'audio' && !isNil(width) && !isNil(height)) {
      next.sourceSize = { width, height }
    }

    isShorter ||= next.durationFrames < clip.durationFrames

    project = replaceClip(project, {
      ...next,
      ...relinkedGrade(clip, grade),
      label,
      sourceRef: toRef,
      hasAudio: clip.hasAudio && info.hasAudio,
      beats: [],
    })
  }

  return { project, isShorter }
}
