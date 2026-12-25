'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

interface ToolButtonProps {
  label: string

  /** Key that does the same. Shown in the tooltip. */
  shortcut?: string
  isActive?: boolean

  /** Only the tool in hand is filled. Switches light up their icon. */
  tone?: 'tool' | 'switch'
  isDisabled?: boolean
  onClick: () => void
  children: ReactNode
}

/** Icon button of the tool row. The active one is filled, as in the mask editor. */
export function ToolButton(props: ToolButtonProps) {
  const { label, shortcut, isActive, isDisabled, tone = 'tool' } = props
  const isTool = isActive === true && tone === 'tool'
  const variant = isTool ? 'primary' : 'ghost'
  const hasShortcut = !isNil(shortcut)
  const hint = hasShortcut ? `${label} (${String(shortcut)})` : label

  return (
    <Tooltip content={hint}>
      <Button
        size="icon"
        variant={variant}
        aria-label={label}
        aria-pressed={isActive}
        className={cn(isActive === true && tone === 'switch' && 'bg-accent/15 text-accent')}
        disabled={isDisabled}
        onClick={props.onClick}
      >
        {props.children}
      </Button>
    </Tooltip>
  )
}
