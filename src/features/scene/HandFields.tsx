'use client'

import { isEqual } from 'lodash-es'

import type { BodyPose, Fingers, HandSide } from '@/core/scene/body-pose'
import {
  FIST,
  FLAT_HAND,
  GRIP,
  PEACE,
  POINTING,
  RELAXED,
  THUMB_UP,
} from '@/core/scene/pose-builder'
import { OptionPopover } from '@/ui/OptionPopover'

import { poseSelected } from './scene-actions'

const HANDS = {
  relaxed: RELAXED,
  flat: FLAT_HAND,
  grip: GRIP,
  fist: FIST,
  point: POINTING,
  peace: PEACE,
  thumb: THUMB_UP,
} satisfies Record<string, Fingers>

type HandShape = keyof typeof HANDS | 'custom'

const SHAPES = Object.keys(HANDS) as HandShape[]

const LABELS: Record<HandShape, string> = {
  relaxed: 'Relaxed',
  flat: 'Flat',
  grip: 'Grip',
  fist: 'Fist',
  point: 'Point',
  peace: 'Peace',
  thumb: 'Thumb up',
  custom: 'Custom',
}

const SIDES = [
  { side: 'left', label: 'Left hand' },
  { side: 'right', label: 'Right hand' },
] as const satisfies readonly HandRow[]

interface HandRow {
  side: HandSide
  label: string
}

interface HandFieldsProps {
  pose: BodyPose
}

/** Finger shape of each hand. */
export function HandFields(props: HandFieldsProps) {
  const { pose } = props

  return (
    <div className="grid grid-cols-2 gap-2 border-b border-line p-3">
      {SIDES.map(({ side, label }) => {
        const current =
          SHAPES.find((shape) => {
            return shape !== 'custom' && isEqual(HANDS[shape], pose.hands[side])
          }) ?? 'custom'

        const handleShape = (shape: HandShape) => {
          if (shape !== 'custom') {
            poseSelected({ ...pose, hands: { ...pose.hands, [side]: HANDS[shape] } })
          }
        }

        return (
          <div key={side} className="space-y-1">
            <p className="text-xxs text-fg-3">{label}</p>
            <OptionPopover
              label={label}
              options={SHAPES}
              labels={LABELS}
              value={current}
              onValueChange={handleShape}
              className="w-full justify-between text-xs"
            />
          </div>
        )
      })}
    </div>
  )
}
