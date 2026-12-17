'use client'

import { useEffect, useEffectEvent } from 'react'

import { DEFAULT_VIDEO_PRESET_ID, findPreset } from '@/core/presets'
import { DEFAULT_IMAGE_PRESET_ID, findImagePreset } from '@/core/presets/image'
import { modelSwitchNotice } from '@/core/presets/reuse-notice'
import { showReuseSwap } from '@/features/shared/reuse-swap'

import type { PickerKind } from './picker-groups'

interface ToolModelResetParams {
  selectedId: string
  kind: PickerKind
  isCatalogLoaded: boolean
  toolModelPresetIds: readonly string[]
  setPreset: (id: string) => void
}

interface DefaultPreset {
  id: string
  title: string
}

function defaultPreset(kind: PickerKind): DefaultPreset {
  if (kind === 'image') {
    return {
      id: DEFAULT_IMAGE_PRESET_ID,
      title: findImagePreset(DEFAULT_IMAGE_PRESET_ID)?.title ?? DEFAULT_IMAGE_PRESET_ID,
    }
  }

  return {
    id: DEFAULT_VIDEO_PRESET_ID,
    title: findPreset(DEFAULT_VIDEO_PRESET_ID)?.title ?? DEFAULT_VIDEO_PRESET_ID,
  }
}

/**
 * Moves a stored tool model to the default generation model.
 * A tool model never stays selected in a generation picker.
 */
export function useToolModelReset(params: ToolModelResetParams): void {
  const { selectedId, kind, isCatalogLoaded, toolModelPresetIds, setPreset } = params

  const reset = useEffectEvent((id: string) => {
    setPreset(id)
  })

  useEffect(() => {
    if (!isCatalogLoaded) {
      return
    }

    if (!toolModelPresetIds.includes(selectedId)) {
      return
    }

    const fallback = defaultPreset(kind)

    reset(fallback.id)

    showReuseSwap({
      draftKey: `tool-model-${kind}`,
      message: modelSwitchNotice(fallback.title),
    })
  }, [selectedId, kind, isCatalogLoaded, toolModelPresetIds])
}
