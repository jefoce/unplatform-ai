'use client'

import { Paintbrush, Scissors, Sparkles } from 'lucide-react'

import { ToolsMenuItem } from './tools-menu-item'

interface ToolsMenuProps {
  hasUpscale: boolean
  hasMatting: boolean
  onSelectUpscale: () => void
  onSelectMatting: () => void
  onSelectMask: () => void
}

/**
 * Stage Tools menu: upscale, background removal and mask.
 */
export function ToolsMenu(props: ToolsMenuProps) {
  const { hasUpscale, hasMatting } = props

  return (
    <div role="menu" aria-label="Tools" data-tools-menu className="w-64 space-y-1">
      <p className="px-2 pt-1 text-xxs font-medium text-fg-3">Tools</p>

      <ToolsMenuItem
        value="upscale"
        icon={<Sparkles size={14} aria-hidden />}
        label="Upscale"
        isDisabled={!hasUpscale}
        onSelect={props.onSelectUpscale}
      />

      <ToolsMenuItem
        value="matting"
        icon={<Scissors size={14} aria-hidden />}
        label="Remove background"
        isDisabled={!hasMatting}
        onSelect={props.onSelectMatting}
      />

      <ToolsMenuItem
        value="mask"
        icon={<Paintbrush size={14} aria-hidden />}
        label="Mask"
        isDisabled={false}
        onSelect={props.onSelectMask}
      />
    </div>
  )
}
