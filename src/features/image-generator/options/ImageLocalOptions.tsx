'use client'

import { isEmpty } from 'lodash-es'
import { Blend, Bookmark } from 'lucide-react'

import {
  HAS_LOCAL_PRESETS,
  type LocalOptions,
  localRunFor,
} from '@/core/presets/common/local-options'
import { LocalPresetPopover } from '@/features/generator/options/LocalPresetPopover'
import { loraChipLabel, LoraPopover } from '@/features/generator/options/LoraPopover'
import { Chip } from '@/ui/Chip'
import { PopoverTrigger } from '@/ui/Popover'

import { useImageGeneratorStore } from '../store'

interface ImageLocalOptionsProps {
  options: LocalOptions
}

/** Preset and LoRA chips of an image model on this Mac. */
export function ImageLocalOptions(props: ImageLocalOptionsProps) {
  const { options } = props

  const local = useImageGeneratorStore((state) => {
    return state.local ?? null
  })

  const setLocal = useImageGeneratorStore((state) => {
    return state.setLocal
  })

  const setResolution = useImageGeneratorStore((state) => {
    return state.setResolution
  })

  const run = localRunFor(local, options)
  const hasPresets = HAS_LOCAL_PRESETS && !isEmpty(options.presets)

  return (
    <>
      {hasPresets && (
        <LocalPresetPopover
          options={options.presets}
          run={run}
          onChange={setLocal}
          onResolution={setResolution}
          icon={<Bookmark size={14} aria-hidden />}
        />
      )}
      {options.hasLoras && (
        <LoraPopover
          options={options.loras}
          run={run}
          onChange={setLocal}
          trigger={
            <PopoverTrigger asChild>
              <Chip size="bar" aria-label="LoRA strengths">
                <Blend size={14} aria-hidden />
                {loraChipLabel(run)}
              </Chip>
            </PopoverTrigger>
          }
        />
      )}
    </>
  )
}
