import { isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import type { PickerModel } from '@/core/feed/picker-model'
import { findPreset } from '@/core/presets'
import { EDIT_NEEDS_REMOTE, editClipTransport } from '@/core/presets/video/edit'

import { videoPickerModel } from '../model/video-picker-model'

interface EditModelsParams {
  entries: readonly CatalogEntry[]
  isRemoteConfigured: boolean | undefined
}

export interface EditModels {
  models: PickerModel[]

  /**
   * The same models as the catalog lists them, with the reason one cannot edit now.
   */
  entries: CatalogEntry[]
}

function blockedReason(entry: CatalogEntry, isRemoteConfigured: boolean | undefined) {
  if (!isNil(entry.edit?.reason)) {
    return entry.edit.reason
  }

  const edit = findPreset(entry.presetId)?.edit

  if (isRemoteConfigured === false && !isNil(edit) && editClipTransport(edit, false) === 'url') {
    return EDIT_NEEDS_REMOTE
  }

  return null
}

/**
 * Models the Edit mode offers. One that cannot run stays in the list with its reason.
 */
export function editModelsOf(params: EditModelsParams): EditModels {
  const result: EditModels = { models: [], entries: [] }

  for (const entry of params.entries) {
    const preset = findPreset(entry.presetId)

    if (isNil(entry.edit) || isNil(preset)) {
      continue
    }

    const reason = blockedReason(entry, params.isRemoteConfigured)

    result.models.push(videoPickerModel(preset, null))

    if (isNil(reason)) {
      result.entries.push(entry)

      continue
    }

    result.entries.push({ ...entry, status: 'invalid', reason })
  }

  return result
}

/**
 * Model to switch to when the current one cannot edit, or null when it can or none does.
 */
export function editFallbackId(models: EditModels, currentId: string): string | null {
  const usable = models.entries.filter((entry) => {
    return entry.status === 'available' || entry.status === 'unverified'
  })

  const isUsable = usable.some((entry) => {
    return entry.presetId === currentId
  })

  if (isUsable) {
    return null
  }

  return usable[0]?.presetId ?? null
}
