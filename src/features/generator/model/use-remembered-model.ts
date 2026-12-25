'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'

import { type PickerDraft, resolvedModel } from './use-model-picker'

interface RememberedModelParams {
  selectedId: string
  entry: CatalogEntry | null
  draft: PickerDraft
}

/**
 * Keeps the title, badge and icon of the selected model in the draft,
 * so the trigger can name it before the catalog loads.
 */
export function useRememberedModel(params: RememberedModelParams): void {
  const { selectedId, entry, draft } = params
  const { savedTitle, savedBadge, savedIcon, rememberModel } = draft
  const resolved = resolvedModel({ entry, selectedId })

  useEffect(() => {
    if (isNil(resolved.title)) {
      return
    }

    const isUnchanged =
      resolved.title === savedTitle && resolved.badge === savedBadge && resolved.icon === savedIcon

    if (isUnchanged) {
      return
    }

    rememberModel({
      id: selectedId,
      title: resolved.title,
      badge: resolved.badge,
      icon: resolved.icon,
    })
  }, [
    selectedId,
    resolved.title,
    resolved.badge,
    resolved.icon,
    savedTitle,
    savedBadge,
    savedIcon,
    rememberModel,
  ])
}
