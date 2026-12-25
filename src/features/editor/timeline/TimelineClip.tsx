'use client'

import { transitionFrames } from '@/core/editor/timeline-math'
import type { EditorClip, EditorClipKind, EditorProject } from '@/core/editor/types'
import { cn } from '@/lib/cn'

import { useEditorStore } from '../editor-store'
import { useIsMissing } from '../missing-store'
import { ClipRunBar } from '../tools/ClipRunBar'
import { clipLabel } from './clip-label'
import { ClipArt } from './ClipArt'
import { ClipBeats } from './ClipBeats'
import { ClipFades } from './ClipFades'
import { ClipLabel } from './ClipLabel'
import { ClipVolume } from './ClipVolume'
import { MotionMarks } from './MotionMarks'
import { AUDIO_ROW, useTimelineView, VIDEO_ROW } from './timeline-view'
import { TransitionMark } from './TransitionMark'
import { TrimHandle } from './TrimHandle'
import { useClipMove } from './use-clip-move'

interface TimelineClipProps {
  project: EditorProject
  clip: EditorClip

  /** Top of its track inside the clip layer. */
  rowTop: number
}

const KIND_CLASSES = {
  video: 'bg-surface-2',
  image: 'bg-surface-2',
  title: 'bg-violet/40',
  audio: 'bg-teal/20',
} satisfies Record<EditorClipKind, string>

const ROW_GAP = 6

/** Under this width labels and handles would only cover the clip. */
const DETAIL_WIDTH = 36

/** One clip with its picture strip, waveform, volume line, fades and trim handles. */
export function TimelineClip(props: TimelineClipProps) {
  const { project, clip, rowTop } = props

  const zoom = useTimelineView((state) => {
    return state.zoom
  })

  const isSelected = useEditorStore((state) => {
    return state.selectedId === clip.id
  })

  const isGliding = useEditorStore((state) => {
    return state.isGliding
  })

  const isExtra = useEditorStore((state) => {
    return state.extraIds.includes(clip.id)
  })

  const isMissing = useIsMissing(clip)
  const { handlePointerDown, handleClick, isMoving, lift } = useClipMove({ clip, rowTop })
  const pixelsPerFrame = zoom / project.fps
  const width = clip.durationFrames * pixelsPerFrame
  const row = clip.kind === 'audio' ? AUDIO_ROW : VIDEO_ROW
  const height = row - ROW_GAP
  const isPicked = isSelected || isExtra
  const overlap = transitionFrames(project, clip)
  const hasRoom = width > DETAIL_WIDTH

  return (
    <div
      data-clip-id={clip.id}
      data-selected={isPicked}
      data-clip-missing={isMissing}
      role="button"
      tabIndex={0}
      aria-label={clipLabel(clip)}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      className={cn(
        'group/clip pointer-events-auto absolute touch-none overflow-hidden rounded-chip shadow-tile',
        KIND_CLASSES[clip.kind],
        'data-[clip-missing=true]:bg-danger/40',
        isGliding && 'ui-glide',
        isMoving && 'z-10 cursor-grabbing opacity-90 shadow-drag',
      )}
      style={{
        left: clip.startFrame * pixelsPerFrame,
        top: rowTop + ROW_GAP / 2 + lift,
        width,
        height,
      }}
    >
      <ClipArt clip={clip} fps={project.fps} width={width} height={height} />
      <ClipBeats clip={clip} fps={project.fps} width={width} height={height} />
      {hasRoom && <ClipLabel clip={clip} />}
      {clip.hasAudio && (
        <ClipVolume clip={clip} width={width} height={height} isSelected={isSelected} />
      )}
      <MotionMarks clip={clip} fps={project.fps} perFrame={pixelsPerFrame} isShown={isSelected} />
      <ClipFades clip={clip} width={width} height={height} hasHandles={isSelected && hasRoom} />
      {overlap > 0 && (
        <TransitionMark clip={clip} frames={overlap} fps={project.fps} perFrame={pixelsPerFrame} />
      )}
      <div
        className={cn(
          'pointer-events-none absolute inset-0 rounded-chip border border-line-strong',
          isPicked && 'border-2 border-accent',
        )}
      />
      <ClipRunBar clipId={clip.id} />
      <TrimHandle clipId={clip.id} edge="start" isSelected={isSelected} />
      <TrimHandle clipId={clip.id} edge="end" isSelected={isSelected} />
    </div>
  )
}
