'use client'

import { Volume2, VolumeX } from 'lucide-react'

import { getPreset } from '@/core/presets'
import { Chip } from '@/ui/Chip'
import { StaticChip } from '@/ui/StaticChip'

import { useGeneratorStore } from '../store/store'

/**
 * Prompt audio chip with short On or Off text.
 * Spoken name stays Audio on or Audio off.
 */
export function AudioChip() {
  const isAudio = useGeneratorStore((state) => {
    return state.audio
  })

  const setAudio = useGeneratorStore((state) => {
    return state.setAudio
  })

  const preset = getPreset(
    useGeneratorStore((state) => {
      return state.presetId
    }),
  )

  const isEdit = useGeneratorStore((state) => {
    return state.tab === 'edit'
  })

  const handleToggle = (): void => {
    setAudio(!isAudio)
  }

  // No model lets an edit choose its sound.
  if (isEdit) {
    return null
  }

  if (!preset.audio.supported) {
    return (
      <StaticChip data-prompt-chip="audio" aria-label="Audio off" aria-pressed={false}>
        <VolumeX size={14} aria-hidden />
        Off
      </StaticChip>
    )
  }

  if (!preset.audio.canDisable) {
    return (
      <Chip size="sm" data-prompt-chip="audio" aria-label="Audio on" aria-pressed disabled>
        <Volume2 size={14} aria-hidden />
        On
      </Chip>
    )
  }

  const AudioIcon = isAudio ? Volume2 : VolumeX
  const label = isAudio ? 'On' : 'Off'
  const accessibleName = isAudio ? 'Audio on' : 'Audio off'

  return (
    <Chip
      size="sm"
      data-prompt-chip="audio"
      aria-label={accessibleName}
      onClick={handleToggle}
      aria-pressed={isAudio}
    >
      <AudioIcon size={14} aria-hidden />
      {label}
    </Chip>
  )
}
