'use client'

import { isEmpty } from 'lodash-es'
import useSWR, { useSWRConfig } from 'swr'

import { listOldModels, removeOldModel } from '@/lib/api/models'
import { OLD_MODELS_KEY } from '@/lib/api/swr-keys'

import { OldModelRow } from './old-model-row'

/**
 * Stale model folders the current presets no longer use.
 * Hidden while every folder maps to a current id.
 */
export function OldModelsSection() {
  const { data } = useSWR(OLD_MODELS_KEY, listOldModels)
  const { mutate } = useSWRConfig()
  const files = data ?? []

  if (isEmpty(files)) {
    return null
  }

  const handleRemoved = async () => {
    await mutate(OLD_MODELS_KEY)
  }

  return (
    <div data-old-models className="space-y-2">
      <div className="space-y-1">
        <h4 className="text-xs font-semibold tracking-wide text-fg-2 uppercase">Old model files</h4>
        <p className="text-xxs text-fg-3">
          These folders no longer match a current model. Remove them to free the space.
        </p>
      </div>

      {files.map((model) => {
        return (
          <OldModelRow
            key={model.id}
            model={model}
            onRemove={removeOldModel}
            onRemoved={handleRemoved}
          />
        )
      })}
    </div>
  )
}
