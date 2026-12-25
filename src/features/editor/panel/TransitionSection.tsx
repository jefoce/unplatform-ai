'use client'

import {
  ArrowLeft,
  ArrowLeftToLine,
  ArrowUp,
  Blend,
  ChevronsUp,
  CircleOff,
  Droplets,
  Focus,
  type LucideIcon,
  Moon,
  RotateCw,
  Sun,
  Sunrise,
  Tv,
  Wind,
  ZoomIn,
} from 'lucide-react'

import { transitionFrames } from '@/core/editor/timeline-math'
import {
  DEFAULT_TRANSITION_SEC,
  removeTransition,
  setTransition,
} from '@/core/editor/transition-edits'
import { TRANSITION_IDS, TRANSITION_LABELS, type TransitionId } from '@/core/editor/transitions'
import type { EditorClip, EditorProject } from '@/core/editor/types'

import { useEditorStore } from '../editor-store'
import { usePlaybackStore } from '../playback-store'
import { secondsText } from './format-value'
import { IconTile } from './IconTile'
import { PanelSection } from './PanelSection'
import { ValueSlider } from './ValueSlider'

interface TransitionSectionProps {
  project: EditorProject

  /** The later one of the two clips. The transition belongs to it. */
  clip: EditorClip
  title: string
}

const ICONS = {
  dissolve: Blend,
  dip: Moon,
  flash: Sun,
  'slide-left': ArrowLeft,
  'slide-up': ArrowUp,
  zoom: ZoomIn,
  spin: RotateCw,
  glitch: Tv,
  blur: Droplets,
  'zoom-blur': Focus,
  'whip-left': Wind,
  'whip-up': ChevronsUp,
  'push-left': ArrowLeftToLine,
  'light-leak': Sunrise,
} satisfies Record<TransitionId, LucideIcon>

const LONGEST_SEC = 5

/** Sound can only cross over. */
const SOUND_KINDS: readonly TransitionId[] = ['dissolve']

/** Transition from the clip before this one. Its length can also be dragged on the timeline. */
export function TransitionSection(props: TransitionSectionProps) {
  const { project, clip, title } = props
  const { drag, edit, commit } = useEditorStore.getState()
  const overlap = transitionFrames(project, clip)
  const isSound = clip.kind === 'audio'
  const kinds = isSound ? SOUND_KINDS : TRANSITION_IDS
  const defaultFrames = Math.round(DEFAULT_TRANSITION_SEC * project.fps)
  const frames = overlap > 0 ? overlap : defaultFrames

  const handleNone = () => {
    edit((current) => {
      return removeTransition(current, clip.id)
    })
  }

  const handleLength = (value: number) => {
    drag((current) => {
      return setTransition({
        project: current,
        clipId: clip.id,
        kind: clip.transition,
        frames: value * project.fps,
      })
    })
  }

  const pick = (kind: TransitionId) => {
    edit((current) => {
      return setTransition({ project: current, clipId: clip.id, kind, frames })
    })

    commit()
    // The middle of the transition shows best what was picked.
    usePlaybackStore.getState().engine?.scrub(clip.startFrame / project.fps)
  }

  return (
    <PanelSection title={title}>
      <div className="grid grid-cols-5 gap-1.5">
        <IconTile label="None" icon={CircleOff} isActive={overlap === 0} onClick={handleNone} />
        {kinds.map((kind) => {
          const label = isSound ? 'Crossfade' : TRANSITION_LABELS[kind]

          const handlePick = () => {
            pick(kind)
          }

          return (
            <IconTile
              key={kind}
              label={label}
              icon={ICONS[kind]}
              isActive={overlap > 0 && clip.transition === kind}
              onClick={handlePick}
            />
          )
        })}
      </div>
      {overlap > 0 && (
        <ValueSlider
          label="Length"
          value={overlap / project.fps}
          min={0.1}
          max={LONGEST_SEC}
          step={0.1}
          resetTo={DEFAULT_TRANSITION_SEC}
          format={secondsText}
          onChange={handleLength}
        />
      )}
    </PanelSection>
  )
}
