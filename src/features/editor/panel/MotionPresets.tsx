'use client'

import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CircleOff,
  type LucideIcon,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

import { applyMotionPreset, MOTION_PRESETS, type MotionPreset } from '@/core/editor/motion'

import { editSelected } from '../editor-commands'
import { IconTile } from './IconTile'

interface PresetInfo {
  label: string
  icon: LucideIcon
}

const PRESETS = {
  'zoom-in': { label: 'Zoom in', icon: ZoomIn },
  'zoom-out': { label: 'Zoom out', icon: ZoomOut },
  'pan-left': { label: 'Pan left', icon: ArrowLeft },
  'pan-right': { label: 'Pan right', icon: ArrowRight },
  rise: { label: 'Rise', icon: ArrowUp },
  tilt: { label: 'Tilt', icon: RotateCw },
} satisfies Record<MotionPreset, PresetInfo>

function handleNone(): void {
  editSelected((clip) => {
    return { ...clip, motion: [], isMoving: false }
  })
}

interface MotionPresetsProps {
  isStill: boolean
}

/** Movement over the whole clip with one click. */
export function MotionPresets(props: MotionPresetsProps) {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      <IconTile label="None" icon={CircleOff} isActive={props.isStill} onClick={handleNone} />
      {MOTION_PRESETS.map((preset) => {
        const handleClick = () => {
          editSelected((current) => {
            return applyMotionPreset(current, preset)
          })
        }

        return (
          <IconTile
            key={preset}
            label={PRESETS[preset].label}
            icon={PRESETS[preset].icon}
            isActive={false}
            onClick={handleClick}
          />
        )
      })}
    </div>
  )
}
