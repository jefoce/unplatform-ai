'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import type { ModelCatalog } from '@/core/catalog'
import { isImagePreset } from '@/core/presets/common/preset-kind'
import { IMAGE_PRESETS } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import { useMaskAvailabilityStore } from '@/features/image-generator/mask-availability'
import { useSecrets } from '@/features/settings/use-secrets'
import { useEndpointsSnapshot } from '@/features/shared/endpoints-status-context'
import { useCatalog } from '@/lib/api/catalog'
import { useCredits } from '@/lib/api/credits'

import { presetReady } from '../use-provider-ready'

function imageCandidates(catalog: ModelCatalog | null | undefined): ImagePreset[] {
  const byId = new Map(
    IMAGE_PRESETS.map((preset) => {
      return [preset.id, preset] as const
    }),
  )

  for (const entry of catalog?.entries ?? []) {
    const preset = entry.preset

    if (!isNil(preset) && isImagePreset(preset)) {
      byId.set(preset.id, preset)
    }
  }

  return [...byId.values()]
}

/**
 * Publishes the ready image models for the mask switch and the record editor.
 */
export function useMaskModelAvailability(): void {
  const { status } = useSecrets()
  const { credits } = useCredits()
  const { endpoints } = useEndpointsSnapshot()
  const { catalog, isLoading } = useCatalog()

  const setReady = useMaskAvailabilityStore((state) => {
    return state.setReady
  })

  useEffect(() => {
    const ready = imageCandidates(catalog).filter((preset) => {
      return presetReady({
        presetId: preset.id,
        status,
        credits,
        endpoints,
        catalog,
        isLoading,
        kind: 'image',
      }).isReady
    })

    setReady(ready)
  }, [status, credits, endpoints, catalog, isLoading, setReady])
}
