'use client'

import { Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'

import { OptionPopover } from '@/ui/OptionPopover'

interface QualityOptionPopoverProps<T extends string> {
  options: readonly T[]
  labels: Readonly<Partial<Record<T, string>>>
  value: T
  onValueChange: (value: T) => void
  trigger?: ReactNode
}

/**
 * Shared quality chip and options menu for the video and image bars.
 */
export function QualityOptionPopover<T extends string>(props: QualityOptionPopoverProps<T>) {
  const { options, labels, value } = props

  return (
    <OptionPopover
      label="Quality"
      options={options}
      labels={labels}
      value={value}
      onValueChange={props.onValueChange}
      icon={<Sparkles size={14} aria-hidden />}
      contentClassName="max-h-[min(60vh,22rem)] overflow-y-auto"
      trigger={props.trigger}
    />
  )
}
