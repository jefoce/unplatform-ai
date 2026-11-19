'use client'

import { Sparkles } from 'lucide-react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { ToolsMenuItem } from './tools-menu-item'

const ITEM_CLASSES =
  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-fg transition hover:bg-hover disabled:text-fg-3'

interface ToolsMenuProps {
  hasUpscale: boolean
  mattingSources: ToolAvailabilityEntry[]
  onSelectUpscale: () => void
  onSelectMatting: (source: ToolAvailabilityEntry) => void
}

/**
 * Stage Tools menu: upscale plus every available background remover.
 */
export function ToolsMenu(props: ToolsMenuProps) {
  const { hasUpscale, mattingSources } = props

  return (
    <div role="menu" aria-label="Tools" data-tools-menu className="w-64 space-y-1">
      <p className="px-2 pt-1 text-xxs font-medium text-fg-3">Tools</p>

      <button
        type="button"
        role="menuitem"
        className={ITEM_CLASSES}
        disabled={!hasUpscale}
        onClick={props.onSelectUpscale}
      >
        <Sparkles size={14} aria-hidden />
        Upscale
      </button>

      {mattingSources.map((source) => {
        return (
          <ToolsMenuItem
            key={`${source.engine}:${source.endpointId ?? ''}:${source.modelId}`}
            source={source}
            onSelect={props.onSelectMatting}
          />
        )
      })}

      {mattingSources.length === 0 && (
        <p className="px-2 pb-1 text-xxs text-fg-3">No background remover is available.</p>
      )}
    </div>
  )
}
