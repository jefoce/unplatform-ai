'use client'

import { useRef } from 'react'
import { isNil } from 'lodash-es'

import { trackClips } from '@/core/editor/timeline-math'
import { canRemoveTrack } from '@/core/editor/track-edits'
import type { EditorProject, EditorTrack } from '@/core/editor/types'
import { isMediaDragPayload } from '@/core/media/drag-payload'
import { resolveMediaDrag } from '@/features/shared/media/resolve-media-drag'
import { cn } from '@/lib/cn'
import { isOwnEvent } from '@/lib/events'
import { toastError } from '@/lib/notify'
import { useBoolean } from '@/lib/use-boolean'
import type { DragPoint } from '@/ui/pointer-drag-controller'
import { usePointerDropTarget } from '@/ui/use-pointer-drag'

import { useEditorStore } from '../editor-store'
import { addUpload } from '../new-items'
import { AUDIO_ROW, useTimelineView, VIDEO_ROW } from './timeline-view'
import { TimelineClip } from './TimelineClip'
import { TrackHead } from './TrackHead'

interface TimelineRowProps {
  project: EditorProject
  track: EditorTrack
}

function handleDeselect(event: React.PointerEvent<HTMLElement>): void {
  if (isOwnEvent(event)) {
    useEditorStore.getState().select(null)
  }
}

/** One track: its head and its clips. Media can be dropped anywhere on it. */
export function TimelineRow(props: TimelineRowProps) {
  const { project, track } = props
  const areaRef = useRef<HTMLDivElement>(null)
  const over = useBoolean()

  const zoom = useTimelineView((state) => {
    return state.zoom
  })

  const drop = async (payload: unknown, point: DragPoint): Promise<void> => {
    const left = areaRef.current?.getBoundingClientRect().left

    if (!isMediaDragPayload(payload) || isNil(left)) {
      return
    }

    try {
      const upload = await resolveMediaDrag(payload)

      if (!isNil(upload)) {
        const frame = Math.max(0, Math.round(((point.x - left) / zoom) * project.fps))

        await addUpload(upload, { trackId: track.id, frame, projectId: project.id })
      }
    } catch (error) {
      toastError(error, 'Could not add this file')
    }
  }

  const handleDrop = (payload: unknown, point: DragPoint) => {
    over.off()
    void drop(payload, point)
  }

  usePointerDropTarget({
    ref: areaRef,
    accepts: isMediaDragPayload,
    onHover: over.on,
    onLeave: over.off,
    onDrop: handleDrop,
  })

  const height = track.kind === 'video' ? VIDEO_ROW : AUDIO_ROW

  return (
    <div data-track-id={track.id} className="flex border-b border-line" style={{ height }}>
      <TrackHead track={track} isRemovable={canRemoveTrack(project, track)} />
      <div
        ref={areaRef}
        onPointerDown={handleDeselect}
        className={cn('relative flex-1 bg-surface', over.value && 'bg-hover-strong')}
      >
        {trackClips(project, track.id).map((clip) => {
          return <TimelineClip key={clip.id} project={project} clip={clip} />
        })}
      </div>
    </div>
  )
}
