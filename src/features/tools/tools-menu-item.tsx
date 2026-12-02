'use client'

import { type ReactNode, useId } from 'react'
import { isNil } from 'lodash-es'

import { Tooltip } from '@/ui/Tooltip'

const ITEM_CLASSES =
  'flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-xs text-fg transition hover:bg-hover disabled:text-fg-3'

interface ToolsMenuItemProps {
  value: string
  demoTool: string
  icon: ReactNode
  label: string
  isDisabled: boolean
  reason: string | null
  onSelect: () => void
}

/**
 * One tool row in the stage Tools menu.
 */
export function ToolsMenuItem(props: ToolsMenuItemProps) {
  const { icon, label, isDisabled, reason } = props
  const reasonId = useId()

  const button = (
    <button
      type="button"
      role="menuitem"
      data-tools-entry={props.value}
      data-demo-tool={props.demoTool}
      className={ITEM_CLASSES}
      disabled={isDisabled}
      onClick={props.onSelect}
    >
      {icon}
      {label}
    </button>
  )

  if (!isDisabled || isNil(reason)) {
    return button
  }

  return (
    <Tooltip content={reason}>
      <span tabIndex={0} aria-describedby={reasonId} className="block outline-none">
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
        {button}
      </span>
    </Tooltip>
  )
}
