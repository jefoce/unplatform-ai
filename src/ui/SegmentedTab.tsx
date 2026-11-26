'use client'

import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

import { SEGMENTED_ITEM_CLASSES } from './segmented-control'

export interface SegmentedTabOption {
  value: string
  label: ReactNode
  disabled?: boolean
}

interface SegmentedTabProps {
  option: SegmentedTabOption
  isActive: boolean
  sizeClass: string
  onValueChange: (value: string) => void
}

/** One tab button in a segmented control. */
export function SegmentedTab(props: SegmentedTabProps) {
  const { option, isActive, sizeClass } = props

  const handleSelect = () => {
    props.onValueChange(option.value)
  }

  return (
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      disabled={option.disabled}
      onClick={handleSelect}
      className={cn(
        SEGMENTED_ITEM_CLASSES,
        'relative font-semibold',
        sizeClass,
        isActive && 'text-fg',
        !isActive && 'text-fg-2 hover:text-fg',
      )}
    >
      {isActive && (
        <span
          className="absolute inset-0.5 rounded-control bg-hover-strong shadow-pill"
          aria-hidden
        />
      )}
      <span className="relative">{option.label}</span>
    </button>
  )
}
