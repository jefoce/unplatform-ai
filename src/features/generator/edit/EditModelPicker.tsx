'use client'

import { useEffect, useMemo } from 'react'
import { isNil } from 'lodash-es'

import { useCatalog } from '@/lib/api/catalog'
import { useRemoteStatus } from '@/lib/api/remote'
import type { QuotePriceValues } from '@/ui/Price'

import { ModelPicker } from '../model/ModelPicker'
import { useGeneratorStore } from '../store/store'
import { editFallbackId, editModelsOf } from './edit-models'

interface EditModelPickerProps {
  quote: QuotePriceValues
  priceHint: string | null
}

/**
 * Model picker of the Edit mode, with only the models that edit videos.
 */
export function EditModelPicker(props: EditModelPickerProps) {
  const { catalog } = useCatalog()
  const isRemoteConfigured = useRemoteStatus()

  const presetId = useGeneratorStore((state) => {
    return state.presetId
  })

  const setPreset = useGeneratorStore((state) => {
    return state.setPreset
  })

  const models = useMemo(() => {
    return editModelsOf({ entries: catalog?.entries ?? [], isRemoteConfigured })
  }, [catalog, isRemoteConfigured])

  const fallbackId = editFallbackId(models, presetId)

  // Cloud storage decides which models work, so the first usable one stands in.
  useEffect(() => {
    if (!isNil(fallbackId) && !isNil(isRemoteConfigured)) {
      setPreset(fallbackId)
    }
  }, [fallbackId, isRemoteConfigured, setPreset])

  return (
    <ModelPicker
      models={models.models}
      catalogEntries={models.entries}
      quote={props.quote}
      priceHint={props.priceHint}
    />
  )
}
