'use client'

import { Headphones, Volume2, VolumeX, X } from 'lucide-react'

import { patchTrack } from '@/core/editor/edits'
import { removeTrack } from '@/core/editor/track-edits'
import type { EditorTrack } from '@/core/editor/types'
import { cn } from '@/lib/cn'
import { IconButton } from '@/ui/IconButton'

import { useEditorStore } from '../editor-store'
import { HEAD_WIDTH } from './timeline-view'

interface TrackHeadProps {
  track: EditorTrack

  /** An empty track that is not the last of its kind. */
  isRemovable: boolean
}

/** Track name with mute and solo. It stays in place while the timeline scrolls. */
export function TrackHead(props: TrackHeadProps) {
  const { track } = props

  const edit = useEditorStore((state) => {
    return state.edit
  })

  const MuteIcon = track.isMuted ? VolumeX : Volume2
  const muteLabel = track.isMuted ? `Unmute ${track.id}` : `Mute ${track.id}`

  const handleMute = () => {
    edit((project) => {
      return patchTrack(project, { id: track.id, isMuted: !track.isMuted })
    })
  }

  const handleSolo = () => {
    edit((project) => {
      return patchTrack(project, { id: track.id, isSolo: !track.isSolo })
    })
  }

  const handleRemove = () => {
    edit((project) => {
      return removeTrack(project, track.id)
    })
  }

  return (
    <div
      className="group/head sticky left-0 z-30 flex shrink-0 items-center gap-0.5 border-r border-line bg-surface-2 pr-1 pl-3"
      style={{ width: HEAD_WIDTH }}
    >
      <span className="flex-1 text-xs font-semibold text-fg-2">{track.id}</span>
      <IconButton
        size="sm"
        label={muteLabel}
        aria-pressed={track.isMuted}
        className={cn(track.isMuted && 'text-danger')}
        onClick={handleMute}
      >
        <MuteIcon size={14} aria-hidden />
      </IconButton>
      <IconButton
        size="sm"
        label={`Solo ${track.id}`}
        aria-pressed={track.isSolo}
        className={cn(track.isSolo && 'text-accent')}
        onClick={handleSolo}
      >
        <Headphones size={14} aria-hidden />
      </IconButton>
      {props.isRemovable && (
        <IconButton
          size="sm"
          label={`Remove ${track.id}`}
          className="absolute left-0.5 size-5 bg-surface-2 opacity-0 group-hover/head:opacity-100 focus-visible:opacity-100"
          onClick={handleRemove}
        >
          <X size={12} aria-hidden />
        </IconButton>
      )}
    </div>
  )
}
