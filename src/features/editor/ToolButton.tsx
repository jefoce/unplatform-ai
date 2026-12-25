'use client'

import { compact } from 'lodash-es'
import type { LucideIcon } from 'lucide-react'

import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

import { GROUP_BUTTON_CLASSES } from './editor-classes'

interface ToolButtonProps {
  label: string

  /** Shortcut shown in the tooltip. */
  shortcut?: string
  icon: LucideIcon
  isActive?: boolean
  isDisabled?: boolean
  onClick: () => void
}

/** Icon button of a toolbar group. */
export function ToolButton(props: ToolButtonProps) {
  const { label, isActive, isDisabled = false } = props
  const Icon = props.icon
  const hint = compact([label, props.shortcut]).join(' · ')
  const isOn = isActive === true
  const variant = isOn ? 'soft' : 'ghost'

  return (
    <Tooltip content={hint}>
      <Button
        size="sm"
        variant={variant}
        className={cn(GROUP_BUTTON_CLASSES, 'ui-press', isOn && 'text-accent hover:text-accent')}
        aria-label={label}
        aria-pressed={isActive}
        disabled={isDisabled}
        onClick={props.onClick}
      >
        <Icon size={15} aria-hidden />
      </Button>
    </Tooltip>
  )
}
