'use client'

import { Settings } from 'lucide-react'

import { openSettings } from '@/features/settings/settings-store'

import { CreditsBadge } from '../credits/CreditsBadge'
import { WorkspaceSwitch } from './WorkspaceSwitch'

interface PanelHeaderProps {
  isKeyMissing: boolean
}

function handleOpenSettings(): void {
  openSettings()
}

/**
 * Workspace switch, settings shortcut and credits.
 */
export function PanelHeader(props: PanelHeaderProps) {
  const settingsLabel = props.isKeyMissing ? 'Settings, API key missing' : 'Settings'

  return (
    <div className="-mx-2 -mt-3.25 mb-6.25 flex h-12 items-center gap-3 px-2">
      <WorkspaceSwitch />
      <div data-header-actions="" className="flex flex-1 items-center gap-1.5">
        <button
          type="button"
          aria-label={settingsLabel}
          onClick={handleOpenSettings}
          className="relative inline-flex size-7 items-center justify-center rounded-control glass-control text-fg-2 hover:bg-hover hover:text-fg"
        >
          <Settings size={14} aria-hidden />
          {props.isKeyMissing && (
            <span
              className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-danger"
              aria-hidden
            />
          )}
        </button>
        <span className="ml-auto flex">
          <CreditsBadge />
        </span>
      </div>
    </div>
  )
}
