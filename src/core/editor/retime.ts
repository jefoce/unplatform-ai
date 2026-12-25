import { shiftPoints } from './motion'
import { clipEndFrame } from './timeline-math'
import type { EditorClip, EditorProject } from './types'

/**
 * The same project with another frame rate. Both edges of a clip are rounded on the timeline,
 * so clips that touch still touch and transitions keep their overlap.
 */
export function changeFps(project: EditorProject, fps: number): EditorProject {
  const ratio = fps / project.fps

  if (ratio === 1) {
    return project
  }

  const moved = (frame: number): number => {
    return Math.round(frame * ratio)
  }

  const clips = project.clips.map((clip): EditorClip => {
    const startFrame = moved(clip.startFrame)
    const durationFrames = Math.max(1, moved(clipEndFrame(clip)) - startFrame)
    const fadeInFrames = Math.min(moved(clip.fadeInFrames), durationFrames)

    return {
      ...clip,
      startFrame,
      durationFrames,
      fadeInFrames,
      fadeOutFrames: Math.min(moved(clip.fadeOutFrames), durationFrames - fadeInFrames),
      ...shiftPoints(clip, { frames: 0, ratio }),
    }
  })

  return { ...project, fps, clips }
}
