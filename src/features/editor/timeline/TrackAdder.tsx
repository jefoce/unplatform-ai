'use client'

import { EDITOR_TRACKS_MAX } from '@/core/editor/limits'
import { addTrack, tracksOf } from '@/core/editor/track-edits'
import { type EditorProject, type EditorTrackKind } from '@/core/editor/types'
import { Tooltip } from '@/ui/Tooltip'

import { useEditorStore } from '../editor-store'
import { HEAD_WIDTH } from './timeline-view'

interface TrackAdderProps {
  project: EditorProject
}

interface TrackChoice {
  kind: EditorTrackKind
  text: string
  label: string
}

const KINDS: TrackChoice[] = [
  { kind: 'video', text: '+ Video', label: 'Add a video track' },
  { kind: 'audio', text: '+ Audio', label: 'Add an audio track' },
]

/** Corner over the track names, with one button per kind of track. */
export function TrackAdder(props: TrackAdderProps) {
  const { project } = props

  return (
    <div
      className="sticky left-0 z-30 flex shrink-0 items-center border-r border-line bg-surface-2 px-1"
      style={{ width: HEAD_WIDTH }}
    >
      {KINDS.map(({ kind, text, label }) => {
        const handleAdd = () => {
          useEditorStore.getState().edit((current) => {
            return addTrack(current, kind)
          })
        }

        return (
          <Tooltip key={kind} content={label}>
            <button
              type="button"
              aria-label={label}
              disabled={tracksOf(project, kind).length >= EDITOR_TRACKS_MAX}
              onClick={handleAdd}
              className="h-5 flex-1 rounded-chip text-xxs font-medium text-fg-2 hover:bg-hover-strong hover:text-fg disabled:opacity-40"
            >
              {text}
            </button>
          </Tooltip>
        )
      })}
    </div>
  )
}
