'use client'

import { isEmpty, isNil } from 'lodash-es'
import { Blend, Bookmark } from 'lucide-react'

import { findPreset } from '@/core/presets'
import { HAS_LOCAL_PRESETS, localRunFor } from '@/core/presets/common/local-options'

import { useGeneratorStore } from '../store/store'
import { localPresetName, LocalPresetPopover } from './LocalPresetPopover'
import { loraChipLabel, LoraPopover } from './LoraPopover'
import { SettingIconChip } from './SettingIconChip'

/** Preset and LoRA controls of a video model on this Mac. */
export function LocalSettings() {
  const presetId = useGeneratorStore((state) => {
    return state.presetId
  })

  const local = useGeneratorStore((state) => {
    return state.local
  })

  const setLocal = useGeneratorStore((state) => {
    return state.setLocal
  })

  const setResolution = useGeneratorStore((state) => {
    return state.setResolution
  })

  const options = findPreset(presetId)?.local

  if (isNil(options)) {
    return null
  }

  const run = localRunFor(local, options)
  const hasPresets = HAS_LOCAL_PRESETS && !isEmpty(options.presets)
  const presetName = localPresetName(options.presets, run)

  return (
    <>
      {hasPresets && (
        <LocalPresetPopover
          options={options.presets}
          run={run}
          onChange={setLocal}
          onResolution={setResolution}
          trigger={
            <SettingIconChip
              ariaLabel={`Preset: ${presetName}`}
              tooltip={`Preset: ${presetName}`}
              icon={<Bookmark size={14} aria-hidden />}
              label={presetName}
            />
          }
        />
      )}
      {options.hasLoras && (
        <LoraPopover
          options={options.loras}
          run={run}
          onChange={setLocal}
          trigger={
            <SettingIconChip
              ariaLabel="LoRA strengths"
              tooltip="LoRA strengths"
              icon={<Blend size={14} aria-hidden />}
              label={loraChipLabel(run)}
            />
          }
        />
      )}
    </>
  )
}
