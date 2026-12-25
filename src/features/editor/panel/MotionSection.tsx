'use client'

import { isEmpty } from 'lodash-es'

import {
  changePose,
  hasMotionPoint,
  isAnimated,
  motionAt,
  type MotionPose,
  toggleMotionPoint,
} from '@/core/editor/motion'
import { type EditorClip, NEW_MOTION_BLUR } from '@/core/editor/types'

import { changeSelected, editSelected } from '../editor-commands'
import { useClipFrame } from '../use-playhead-frame'
import { degrees, gainPercent, percent } from './format-value'
import { MotionPresets } from './MotionPresets'
import { PanelSection } from './PanelSection'
import { ValueSlider } from './ValueSlider'

interface MotionSectionProps {
  clip: EditorClip
  fps: number
}

function handleBlur(motionBlur: number): void {
  changeSelected((current) => {
    return { ...current, motionBlur }
  })
}

/** Movement over time: one click presets, or points of its own at the playhead. */
export function MotionSection(props: MotionSectionProps) {
  const { clip, fps } = props
  const frame = useClipFrame(clip, fps)
  const pose = motionAt(clip, frame)

  const change = (part: Partial<MotionPose>) => {
    changeSelected((current) => {
      return changePose(current, { frame, change: part })
    })
  }

  const handleZoom = (zoom: number) => {
    change({ zoom })
  }

  const handleTurn = (turn: number) => {
    change({ turn })
  }

  const handleToggle = () => {
    editSelected((current) => {
      return toggleMotionPoint(current, frame)
    })
  }

  const point = {
    isAnimated: isAnimated(clip),
    isHere: hasMotionPoint(clip, frame),
    onToggle: handleToggle,
  }

  return (
    <PanelSection title="Motion">
      <MotionPresets isStill={isEmpty(clip.motion)} />
      <ValueSlider
        label="Zoom"
        value={pose.zoom}
        min={0.5}
        max={3}
        step={0.01}
        resetTo={1}
        format={gainPercent}
        point={point}
        onChange={handleZoom}
      />
      <ValueSlider
        label="Rotation"
        value={pose.turn}
        min={-180}
        max={180}
        resetTo={0}
        format={degrees}
        point={point}
        onChange={handleTurn}
      />
      <ValueSlider
        label="Motion blur"
        value={clip.motionBlur}
        min={0}
        max={100}
        resetTo={NEW_MOTION_BLUR}
        format={percent}
        onChange={handleBlur}
      />
      {isAnimated(clip) && (
        <p className="text-xxs text-fg-3">
          Move the playhead, then change a value or drag the picture. That adds a point
        </p>
      )}
    </PanelSection>
  )
}
