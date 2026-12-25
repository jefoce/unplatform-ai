import { isNil, some } from 'lodash-es'

import type { EditorSourceInfo } from './api'
import { replaceClip } from './edits'
import { findClip } from './timeline-math'
import type { EditorClip, EditorClipKind, EditorProject } from './types'

interface SwapSourceParams {
  project: EditorProject
  clipId: string

  /** Source the new file was made from. Another one means that the clip moved on. */
  fromRef: string
  toRef: string
  info: EditorSourceInfo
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
  const next = { ...clip, sourceRef: toRef, hasAudio, gradeVersionId: null }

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

/** Puts another file into every clip of a missing one. Null for a file of another kind. */
export function relinkSource(params: RelinkParams): RelinkResult | null {
  const { fromRef, toRef, info, kind, label } = params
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
      label,
      sourceRef: toRef,
      hasAudio: clip.hasAudio && info.hasAudio,
      beats: [],
    })
  }

  return { project, isShorter }
}
