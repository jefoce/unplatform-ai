'use client'

import { Trash2 } from 'lucide-react'

import { secondsFor, type Speech } from '@/core/scene/speech'
import { formatClock } from '@/lib/format'
import { toastError } from '@/lib/notify'
import { Button } from '@/ui/Button'

import { PanelSlider } from './PanelSlider'
import { ToolButton } from './ToolButton'
import { changeStrength, fitClipToVoice, removeVoice } from './voice-actions'

function handleStrength(percent: number): void {
  changeStrength(percent / 100)
}

interface VoiceSettingsProps {
  objectId: string
  speech: Speech
  clipSeconds: number
}

/** Name and length of the voice, how to place it, and how much the mouth moves. */
export function VoiceSettings(props: VoiceSettingsProps) {
  const { objectId, speech, clipSeconds } = props
  const { title, length, strength } = speech
  const percent = Math.round(strength * 100)
  const needed = secondsFor(speech)
  const isLong = length > clipSeconds
  const what = isLong ? 'choose the part that plays' : 'choose when it starts'

  const handleFit = () => {
    fitClipToVoice(objectId, speech).catch(toastError)
  }

  return (
    <>
      <div className="flex h-8 items-center gap-2 text-xs">
        <span className="min-w-0 flex-1 truncate text-fg-2">{title}</span>
        <span className="text-fg-3 tabular-nums">{formatClock(length)}</span>
        <ToolButton label="Remove voice" onClick={removeVoice}>
          <Trash2 size={14} aria-hidden />
        </ToolButton>
      </div>
      <p className="mb-1 text-xs text-fg-3">Drag the voice on the timeline to {what}.</p>
      <PanelSlider
        label="Mouth movement"
        min={0}
        max={200}
        value={percent}
        text={`${String(percent)}%`}
        onChange={handleStrength}
      />
      {needed > clipSeconds && (
        <Button size="sm" variant="ghost" className="mt-1 w-full" onClick={handleFit}>
          Make the clip {needed} s, as long as the voice
        </Button>
      )}
    </>
  )
}
