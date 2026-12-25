'use client'

import { type SettingId, settingLabel } from '@/core/editor/setting-ids'
import {
  changeSetting,
  hasLine,
  hasPointAt,
  settingAt,
  toggleSettingPoint,
} from '@/core/editor/setting-points'
import type { EditorClip } from '@/core/editor/types'

import { changeSelected, editSelected } from '../editor-commands'
import { useProjectFps } from '../editor-store'
import { useClipFrame } from '../use-playhead-frame'
import { percent } from './format-value'
import { ValueSlider } from './ValueSlider'

interface SettingSliderProps {
  clip: EditorClip
  setting: SettingId

  /** Shorter name when the section already says the rest. */
  label?: string
  min?: number
  max?: number
  resetTo: number
  format?: (value: number) => string
}

/**
 * Slider of one clip setting, with its points. Every setting in `SETTING_IDS` uses this,
 * so a new one gets points, undo and export without more code.
 */
export function SettingSlider(props: SettingSliderProps) {
  const { clip, setting, min = 0, max = 100, resetTo, format = percent } = props
  const frame = useClipFrame(clip, useProjectFps())
  const label = props.label ?? settingLabel(setting)

  const handleChange = (value: number) => {
    changeSelected((current) => {
      return changeSetting(current, { setting, value, frame })
    })
  }

  const handleToggle = () => {
    editSelected((current) => {
      return toggleSettingPoint(current, { setting, frame })
    })
  }

  const point = {
    isAnimated: hasLine(clip, setting),
    isHere: hasPointAt(clip, { setting, frame }),
    onToggle: handleToggle,
  }

  return (
    <ValueSlider
      label={label}
      value={settingAt(clip, { setting, frame })}
      min={min}
      max={max}
      resetTo={resetTo}
      format={format}
      point={point}
      onChange={handleChange}
    />
  )
}
