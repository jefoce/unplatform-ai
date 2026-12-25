'use client'

import { Pause, Play } from 'lucide-react'

import { togglePlay, usePlaybackStore } from './playback-store'
import { ToolButton } from './ToolButton'

export function PlayButton() {
  const isPlaying = usePlaybackStore((state) => {
    return state.isPlaying
  })

  const label = isPlaying ? 'Pause' : 'Play'
  const icon = isPlaying ? Pause : Play

  return <ToolButton label={label} shortcut="Space" icon={icon} onClick={togglePlay} />
}
