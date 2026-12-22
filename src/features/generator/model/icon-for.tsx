import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import type { PickerModel } from '@/core/feed/picker-model'
import { findPreset } from '@/core/presets'
import { isCustomPresetId } from '@/core/presets/custom'
import { findImagePreset } from '@/core/presets/image'
import { ModelIcon } from '@/features/shared/ModelIcon'
import { toolIcon } from '@/features/tools/tool-menu-items'
import { BrandMark } from '@/ui/BrandMark'

import type { PickerRow } from './picker-groups'
import { PRESET_ICONS } from './preset-icon'

const ROW_ICON_SIZE = 18

function isLocalRow(row: PickerModel & Partial<PickerRow>): boolean {
  return (
    row.isCustom === true || row.kind === 'custom' || !isNil(row.badge) || isCustomPresetId(row.id)
  )
}

/**
 * Row icon: the brand for an OpenRouter model, the tool's own lucide icon for a
 * tool, the picked icon for a model on this Mac, and nothing for other local
 * models, which keep their badge.
 */
export function iconFor(
  row: PickerModel & Partial<PickerRow>,
  size: number = ROW_ICON_SIZE,
): ReactNode {
  if (!isNil(row.toolKind)) {
    return toolIcon(row.toolKind, size)
  }

  if (!isNil(row.brandKey)) {
    return <BrandMark brandKey={row.brandKey} size={size} />
  }

  if (isLocalRow(row)) {
    return null
  }

  const family = findPreset(row.id)?.family ?? findImagePreset(row.id)?.family ?? null
  const Icon = PRESET_ICONS[row.icon]

  return (
    <ModelIcon
      family={family}
      modelId={row.id}
      title={row.title}
      size={size}
      fallback={<Icon size={size} className="shrink-0 text-fg-2" aria-hidden />}
    />
  )
}
