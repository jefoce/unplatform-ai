'use client'

import { Eraser, Paintbrush, Scissors, Sparkles } from 'lucide-react'

import type { RecordKind } from '@/core/feed/grid-item'

import { ToolsMenuItem } from './tools-menu-item'

interface ToolsMenuProps {
  kind: RecordKind
  hasUpscale: boolean
  hasMatting: boolean
  onSelectUpscale: () => void
  onSelectMatting: () => void
  onSelectMask: () => void
  onSelectCleanUp: () => void
}

/**
 * Stage Tools menu: upscale, background removal, mask and clean up.
 * Video gets no mask entry.
 */
export function ToolsMenu(props: ToolsMenuProps) {
  const { kind, hasUpscale, hasMatting } = props
  const hasMask = kind === 'image'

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

      {hasMask && (
        <ToolsMenuItem
          value="mask"
          icon={<Paintbrush size={14} aria-hidden />}
          label="Mask"
          isDisabled={false}
          onSelect={props.onSelectMask}
        />
      )}

      {hasMask && (
        <ToolsMenuItem
          value="clean-up"
          icon={<Eraser size={14} aria-hidden />}
          label="Clean up"
          isDisabled={false}
          onSelect={props.onSelectCleanUp}
        />
      )}
    </div>
  )
}
