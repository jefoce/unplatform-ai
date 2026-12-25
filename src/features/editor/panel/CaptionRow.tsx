'use client'

import { type ChangeEvent, type KeyboardEvent, useState } from 'react'

import { cueText } from '@/core/editor/title-cues'
import type { TitleCue } from '@/core/editor/title-schema'
import type { EditorClip } from '@/core/editor/types'
import { cn } from '@/lib/cn'

import { useProjectFps } from '../editor-store'
import { seekTo, usePlaybackStore } from '../playback-store'
import { timecode } from '../timecode'

interface CaptionRowProps {
  clip: EditorClip
  cue: TitleCue
  index: number
  onChange: (index: number, text: string) => void
}

function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key === 'Enter') {
    event.currentTarget.blur()
  }
}

/** Time and text of one caption. Empty text removes it. */
export function CaptionRow(props: CaptionRowProps) {
  const { clip, cue, index } = props
  const fps = useProjectFps()
  const [text, setText] = useState(cueText(cue))
  const startSec = (clip.startFrame + cue.frame) / fps
  const endSec = (clip.startFrame + cue.endFrame) / fps

  const isShown = usePlaybackStore((state) => {
    return state.timeSec >= startSec && state.timeSec < endSec
  })

  const handleSeek = () => {
    seekTo(startSec + 0.01 / fps)
  }

  const handleText = (event: ChangeEvent<HTMLInputElement>) => {
    setText(event.target.value)
  }

  const handleBlur = () => {
    if (text !== cueText(cue)) {
      props.onChange(index, text)
    }
  }

  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={handleSeek}
        className={cn(
          'w-14 shrink-0 text-left text-xxs text-fg-3 tabular-nums hover:text-fg',
          isShown && 'text-accent hover:text-accent',
        )}
      >
        {timecode(startSec, fps)}
      </button>
      <input
        aria-label={`Caption ${index + 1}`}
        value={text}
        onChange={handleText}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        onFocus={handleSeek}
        className="h-7 min-w-0 flex-1 rounded-chip bg-surface px-2 text-xs text-fg outline-none focus:bg-hover-strong"
      />
    </div>
  )
}
