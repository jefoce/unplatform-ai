import { isEmpty } from 'lodash-es'

import { beatFrames } from '@/core/editor/snapping'
import type { EditorClip } from '@/core/editor/types'

interface ClipBeatsProps {
  clip: EditorClip
  fps: number
  width: number
  height: number
}

/** Short lines at the beats of a clip. One path, because a song has hundreds. */
export function ClipBeats(props: ClipBeatsProps) {
  const { clip, fps, width, height } = props
  const frames = beatFrames(clip, fps)

  if (isEmpty(frames)) {
    return null
  }

  const perFrame = width / clip.durationFrames

  const path = frames
    .map((frame) => {
      return `M${((frame - clip.startFrame) * perFrame).toFixed(1)} ${height - 9}V${height}`
    })
    .join('')

  return (
    <svg
      data-clip-beats={frames.length}
      width={width}
      height={height}
      className="pointer-events-none absolute inset-0 text-accent"
      aria-hidden
    >
      <path d={path} stroke="currentColor" strokeWidth={1.5} />
    </svg>
  )
}
