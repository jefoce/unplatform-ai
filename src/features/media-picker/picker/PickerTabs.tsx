'use client'

import { isNil } from 'lodash-es'
import { Plus, X } from 'lucide-react'

import type { FolderItem } from '@/core/schemas/folder-item'
import { IconButton } from '@/ui/IconButton'

import { FolderTabButton } from '../folders/FolderTabButton'
import type { PickerTabItem } from './picker-tab-list'
import { PickerStaticTab } from './PickerStaticTab'

export interface PickerTabsProps {
  tabs: PickerTabItem[]
  folders: FolderItem[]
  activeTab: string
  canAddFolder: boolean
  onTabChange: (tab: string) => void
  onAddFolder: () => void
  onDisconnectFolder: (folderId: string) => void
  onClose?: () => void
}

/**
 * Scrollable pill tabs for uploads and connected folders.
 */
export function PickerTabs(props: PickerTabsProps) {
  const { tabs, folders, activeTab } = props

  return (
    <div className="flex h-12 shrink-0 items-center gap-2 rounded-control glass px-2 linux:bg-page-2">
      <div className="flex flex-1 scrollbar-none items-center gap-0.5 overflow-x-auto rounded-control glass-control p-0.5 [&::-webkit-scrollbar]:hidden">
        {tabs.map((tab) => {
          return (
            <PickerStaticTab
              key={tab.value}
              value={tab.value}
              label={tab.label}
              isActive={activeTab === tab.value}
              onTabChange={props.onTabChange}
            />
          )
        })}

        {folders.map((folder) => {
          return (
            <FolderTabButton
              key={folder.id}
              folder={folder}
              isActive={activeTab === folder.id}
              onTabChange={props.onTabChange}
              onDisconnectFolder={props.onDisconnectFolder}
            />
          )
        })}

        {props.canAddFolder && (
          <button
            type="button"
            onClick={props.onAddFolder}
            className="flex h-9 shrink-0 items-center gap-1 rounded-[calc(var(--radius-control)-2px)] px-3 text-xs text-fg-2 transition hover:bg-hover hover:text-fg"
          >
            <Plus className="size-4" aria-hidden />
            Add folder
          </button>
        )}
      </div>

      {!isNil(props.onClose) && (
        <IconButton label="Close picker" size="md" onClick={props.onClose} className="rounded-full">
          <X className="size-3.5" aria-hidden />
        </IconButton>
      )}
    </div>
  )
}
