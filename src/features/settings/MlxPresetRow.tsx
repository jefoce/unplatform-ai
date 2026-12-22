'use client'

import { isEmpty, isNil } from 'lodash-es'
import { Pencil, Trash2 } from 'lucide-react'

import type { MlxUserPreset } from '@/core/mlx/user-preset'
import { IconButton } from '@/ui/IconButton'

interface MlxPresetRowProps {
  preset: MlxUserPreset
  isBusy: boolean
  onEdit: (preset: MlxUserPreset) => void
  onDelete: (preset: MlxUserPreset) => void
}

function summaryOf(preset: MlxUserPreset): string {
  const { resolution, loras, steps, guidance } = preset
  const parts = [resolution ?? 'Any resolution']

  if (!isEmpty(loras)) {
    parts.push(`${loras.length} LoRA`)
  }

  if (!isNil(steps)) {
    parts.push(`${steps} steps`)
  }

  if (!isNil(guidance)) {
    parts.push(`guidance ${guidance}`)
  }

  return `Preset · ${parts.join(' · ')}`
}

/** One preset the user saved for a model. */
export function MlxPresetRow(props: MlxPresetRowProps) {
  const { preset, isBusy } = props

  const handleEdit = () => {
    props.onEdit(preset)
  }

  const handleDelete = () => {
    props.onDelete(preset)
  }

  return (
    <li data-mlx-preset={preset.id} className="flex items-center gap-3 pl-10">
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-fg">{preset.name}</p>
        <p className="truncate text-xxs text-fg-2">{summaryOf(preset)}</p>
      </div>
      <IconButton label={`Edit preset ${preset.name}`} disabled={isBusy} onClick={handleEdit}>
        <Pencil size={14} aria-hidden />
      </IconButton>
      <IconButton label={`Delete preset ${preset.name}`} disabled={isBusy} onClick={handleDelete}>
        <Trash2 size={14} aria-hidden />
      </IconButton>
    </li>
  )
}
