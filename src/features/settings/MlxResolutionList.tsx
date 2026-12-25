'use client'

import { isEmpty, isEqual } from 'lodash-es'
import { X } from 'lucide-react'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { MLX_RESOLUTIONS_MAX, type MlxSize, sizeLabelOf } from '@/core/mlx/user-preset'
import { Chip } from '@/ui/Chip'

import { MlxPresetSize } from './MlxPresetSize'

interface MlxResolutionListProps {
  model: MlxModelView
  sizes: readonly MlxSize[]
  memoryLimitBytes: number
  onChange: (sizes: MlxSize[]) => void
}

/** Resolutions the user added. They join the model's own in the tab. */
export function MlxResolutionList(props: MlxResolutionListProps) {
  const { model, sizes } = props

  const handleAdd = (size: MlxSize) => {
    const others = sizes.filter((item) => {
      return !isEqual(item, size)
    })

    props.onChange([...others, size])
  }

  const chips = sizes.map((size) => {
    const label = sizeLabelOf(size)

    const handleRemove = () => {
      props.onChange(
        sizes.filter((item) => {
          return !isEqual(item, size)
        }),
      )
    }

    return (
      <Chip key={label} size="sm" aria-label={`Remove ${label}`} onClick={handleRemove}>
        {label}
        <X size={12} aria-hidden />
      </Chip>
    )
  })

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-fg">Your resolutions</p>
      {!isEmpty(sizes) && <div className="flex flex-wrap gap-1.5">{chips}</div>}
      {sizes.length < MLX_RESOLUTIONS_MAX && (
        <MlxPresetSize model={model} memoryLimitBytes={props.memoryLimitBytes} onAdd={handleAdd} />
      )}
    </div>
  )
}
