'use client'

import { isNil } from 'lodash-es'

import { projectDurationSec } from '@/core/editor/timeline-math'

import { useEditorStore } from './editor-store'
import { usePlaybackStore } from './playback-store'
import { timecode } from './timecode'

/** Playhead and length as minutes, seconds and frames. */
export function TimeText() {
  const timeSec = usePlaybackStore((state) => {
    return state.timeSec
  })

  const project = useEditorStore((state) => {
    return state.project
  })

  if (isNil(project)) {
    return null
  }

  return (
    <span className="px-2 text-xs font-medium text-fg-3 tabular-nums">
      <span className="text-fg">{timecode(timeSec, project.fps)}</span>
      {` / ${timecode(projectDurationSec(project), project.fps)}`}
    </span>
  )
}
