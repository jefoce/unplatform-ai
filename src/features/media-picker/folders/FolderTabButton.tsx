'use client'

import { X } from 'lucide-react'
import type { MouseEvent } from 'react'

import type { FolderItem } from '@/core/schemas/folder-item'
import { cn } from '@/lib/cn'

import { tabClass } from '../picker/tab-class'

interface FolderTabButtonProps {
  folder: FolderItem
  isActive: boolean
  onTabChange: (tab: string) => void
  onDisconnectFolder: (folderId: string) => void
}

/**
 * Folder tab with its disconnect control.
 */
export function FolderTabButton(props: FolderTabButtonProps) {
  const { folder, isActive } = props

  const handleSelect = () => {
    props.onTabChange(folder.id)
  }

  const handleDisconnect = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    props.onDisconnectFolder(folder.id)
  }

  const iconClass = 'text-fg-2 hover:bg-hover-strong hover:text-fg'

  return (
    <div className="group relative shrink-0">
      <button
        type="button"
        aria-pressed={isActive}
        data-picker-tab={folder.id}
        className={cn(tabClass(isActive), 'pr-8')}
        onClick={handleSelect}
      >
        <span>{folder.name}</span>
      </button>
      <button
        type="button"
        aria-label={`Disconnect ${folder.name}`}
        onClick={handleDisconnect}
        className={cn(
          'absolute top-1/2 right-1 -translate-y-1/2 rounded-chip p-1 opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100',
          iconClass,
        )}
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}
