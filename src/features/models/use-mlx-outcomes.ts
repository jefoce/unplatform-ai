'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { MlxModelView, MlxStatusResponse } from '@/core/mlx/installed-model'
import { refreshCatalog } from '@/lib/api/catalog'

import { isMlxTransfer } from './transfers'

/** Names of the models the picker shows, so a change can refresh it. */
function pickerKey(status: MlxStatusResponse): string {
  return JSON.stringify(
    status.models
      .filter((model) => {
        return model.state === 'installed'
      })
      .map((model) => {
        return [model.id, model.name, model.icon, model.presets, model.resolutions, model.base]
      }),
  )
}

/**
 * Says how a download ended and refreshes the model picker. Lives in Jobs, which is always on the
 * page, because a large model outlasts any visit to Settings.
 */
export function useMlxOutcomes(status: MlxStatusResponse | undefined): void {
  const lastKey = useRef<string | null>(null)
  const moving = useRef<ReadonlySet<string>>(new Set())

  useEffect(() => {
    if (isNil(status)) {
      return
    }

    const key = pickerKey(status)

    if (!isNil(lastKey.current) && lastKey.current !== key) {
      void refreshCatalog()
    }

    lastKey.current = key

    for (const model of status.models) {
      if (moving.current.has(model.id)) {
        notifyEnd(model)
      }
    }

    moving.current = new Set(
      status.models.filter(isMlxTransfer).map((model) => {
        return model.id
      }),
    )
  }, [status])
}

function notifyEnd(model: MlxModelView): void {
  const { state, name, error } = model

  if (state === 'installed') {
    toast.success(`${name} is ready`)
  }

  if (state === 'failed') {
    toast.error(`${name} did not download`, { description: error ?? undefined })
  }
}
