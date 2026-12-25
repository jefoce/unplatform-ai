import { clipEndFrame } from '@/core/editor/timeline-math'
import type { EditorClip, EditorProject } from '@/core/editor/types'

/** Players exist only this close to the playhead, so a long project stays light. */
const KEEP_BEFORE_SEC = 1
const KEEP_AFTER_SEC = 4

interface NearRange {
  fromFrame: number
  toFrame: number
}

function overlaps(clip: EditorClip, range: NearRange): boolean {
  return clip.startFrame < range.toFrame && clipEndFrame(clip) > range.fromFrame
}

/** Parts of a range that no finished piece covers. */
function openRanges(range: NearRange, finished: EditorClip[]): NearRange[] {
  let open = [range]

  for (const piece of finished) {
    open = open.flatMap(({ fromFrame, toFrame }) => {
      const before = { fromFrame, toFrame: Math.min(toFrame, piece.startFrame) }
      const after = { fromFrame: Math.max(fromFrame, clipEndFrame(piece)), toFrame }

      return [before, after].filter((part) => {
        return part.toFrame > part.fromFrame
      })
    })
  }

  return open
}

interface VideosNearParams {
  project: EditorProject
  timeSec: number
  finished: EditorClip[]
  isPlaying: boolean
}

/**
 * Videos that need a player around a time: finished pieces from memory, and the clips
 * themselves where no piece is ready. Sound does not need players, the mixer schedules it.
 */
export function videosNear(params: VideosNearParams): EditorClip[] {
  const { project, timeSec, finished, isPlaying } = params

  const range = {
    fromFrame: (timeSec - KEEP_BEFORE_SEC) * project.fps,
    toFrame: (timeSec + KEEP_AFTER_SEC) * project.fps,
  }

  const pieces = finished.filter((clip) => {
    return overlaps(clip, range)
  })

  // While resting the clips stay loaded too, so the first move of an edit shows at once.
  let open: NearRange[] = [range]

  if (isPlaying) {
    open = openRanges(range, pieces)
  }

  const live = project.clips.filter((clip) => {
    return (
      clip.kind === 'video' &&
      open.some((part) => {
        return overlaps(clip, part)
      })
    )
  })

  return [...pieces, ...live]
}
