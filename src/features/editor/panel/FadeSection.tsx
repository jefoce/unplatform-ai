'use client'

import type { EditorClip } from '@/core/editor/types'

import { changeSelected } from '../editor-commands'
import { secondsText } from './format-value'
import { PanelSection } from './PanelSection'
import { ValueSlider } from './ValueSlider'

interface FadeSectionProps {
  clip: EditorClip
  fps: number
}

const FADE_MAX_SEC = 5

/** Fades for picture and sound together, like the handles on the clip. */
export function FadeSection(props: FadeSectionProps) {
  const { clip, fps } = props
  const roomIn = (clip.durationFrames - clip.fadeOutFrames) / fps
  const roomOut = (clip.durationFrames - clip.fadeInFrames) / fps

  const handleIn = (value: number) => {
    changeSelected((current) => {
      return { ...current, fadeInFrames: Math.round(value * fps) }
    })
  }

  const handleOut = (value: number) => {
    changeSelected((current) => {
      return { ...current, fadeOutFrames: Math.round(value * fps) }
    })
  }

  return (
    <PanelSection title="Fade">
      <ValueSlider
        label="In"
        value={clip.fadeInFrames / fps}
        min={0}
        max={Math.min(FADE_MAX_SEC, roomIn)}
        step={0.1}
        resetTo={0}
        format={secondsText}
        onChange={handleIn}
      />
      <ValueSlider
        label="Out"
        value={clip.fadeOutFrames / fps}
        min={0}
        max={Math.min(FADE_MAX_SEC, roomOut)}
        step={0.1}
        resetTo={0}
        format={secondsText}
        onChange={handleOut}
      />
    </PanelSection>
  )
}
