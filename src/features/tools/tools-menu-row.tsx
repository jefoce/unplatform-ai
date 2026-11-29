'use client'

import type { ToolAvailabilityState } from '@/core/edits/tool-availability'
import type { ToolKind } from '@/core/tools/tool-kind'

import type { ToolMenuItem } from './tool-menu-items'
import { ToolsMenuItem } from './tools-menu-item'

interface ToolsMenuRowProps {
  item: ToolMenuItem
  state: ToolAvailabilityState
  onSelect: (tool: ToolKind) => void
}

function entryValue(kind: ToolKind): string {
  if (kind === 'remove_background') {
    return 'matting'
  }

  return kind
}

/**
 * One tool row wired to the shared menu item.
 */
export function ToolsMenuRow(props: ToolsMenuRowProps) {
  const { item, state } = props

  const handleSelect = () => {
    props.onSelect(item.kind)
  }

  return (
    <ToolsMenuItem
      value={entryValue(item.kind)}
      demoTool={item.kind}
      icon={item.icon}
      label={item.label}
      isDisabled={!state.enabled}
      reason={state.reason}
      onSelect={handleSelect}
    />
  )
}
