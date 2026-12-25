'use client'

import { Music } from 'lucide-react'

interface AudioTrackEmptyProps {
  onPick: () => void

  /** A track was chosen, and its file is gone. */
  isMissing: boolean
}

/** Opens the picker for the audio track. */
export function AudioTrackEmpty(props: AudioTrackEmptyProps) {
  const { isMissing } = props
  const label = isMissing ? 'Audio file missing, pick another one' : 'Audio track'

  return (
    <div className="h-14 concentric glass-control p-1">
      <button
        type="button"
        onClick={props.onPick}
        className="flex size-full items-center gap-3 rounded-control px-3 text-sm font-medium text-fg-2 transition hover:bg-hover"
      >
        <Music size={16} aria-hidden />
        {label}
        {!isMissing && <span className="ml-auto text-3xs font-normal">Optional</span>}
      </button>
    </div>
  )
}
