'use client'

import type { MlxIconKey } from '@/core/mlx/installed-model'
import { cn } from '@/lib/cn'

import { MlxModelIcon } from './MlxModelIcon'

interface MlxIconOptionProps {
  icon: MlxIconKey
  isSelected: boolean
  onSelect: (icon: MlxIconKey) => void
}

/** One icon in the icon row. */
export function MlxIconOption(props: MlxIconOptionProps) {
  const { icon, isSelected } = props

  const handleSelect = () => {
    props.onSelect(icon)
  }

  return (
    <button
      type="button"
      role="radio"
      aria-checked={isSelected}
      aria-label={icon}
      onClick={handleSelect}
      className={cn(
        'flex size-9 items-center justify-center rounded-control border border-line glass-control hover:bg-hover-strong focus-visible:bg-hover-strong',
        isSelected && 'border-accent',
      )}
    >
      <MlxModelIcon icon={icon} size={18} />
    </button>
  )
}
