'use client'

import type { ReactNode } from 'react'

const ITEM_CLASSES =
  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-fg transition hover:bg-hover disabled:text-fg-3'

interface ToolsMenuItemProps {
  value: string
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

  return (
    <button
      type="button"
      role="menuitem"
      data-tools-entry={props.value}
      className={ITEM_CLASSES}
      disabled={isDisabled}
      title={reason ?? undefined}
      onClick={props.onSelect}
    >
      {icon}
      {label}
    </button>
  )
}
