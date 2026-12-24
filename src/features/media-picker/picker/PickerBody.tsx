'use client'

import { type ReactNode, useState } from 'react'
import useSWR from 'swr'

import { fetchFolders } from '@/lib/api/folders'
import { getPlatform } from '@/lib/platform'
import { useBoolean } from '@/lib/use-boolean'

import { AddFolderDialog } from '../folders/AddFolderDialog'
import { useFolderBrowse } from '../folders/use-folder-browse'
import { pickerTabList } from './picker-tab-list'
import { PickerContent } from './PickerContent'
import { PickerTabs } from './PickerTabs'
import { closeMediaPicker, type PickerRequest } from './store'
import { usePauseAudioOnUnmount } from './use-pause-audio'
import { usePickerFolders } from './use-picker-folders'
import { usePickerUpload } from './use-picker-upload'

interface PickerBodyProps {
  request: PickerRequest
  variant?: 'docked' | 'embedded'
  header?: ReactNode
}

/**
 * Picker contents, remounted per request so state starts fresh.
 */
export function PickerBody(props: PickerBodyProps) {
  const { request, variant = 'docked' } = props
  const isEmbedded = variant === 'embedded'
  const onClose = isEmbedded ? undefined : closeMediaPicker
  const [activeTab, setActiveTab] = useState('uploads')
  const folderBrowse = useFolderBrowse()

  const { folderSub, handleReset, handleNavigate } = folderBrowse

  const handleTabChange = (tab: string) => {
    setActiveTab(tab)
    handleReset()
  }

  const { data: folders = [] } = useSWR(['folders'], fetchFolders)

  const { data: canChooseFiles } = useSWR('platform-choose', async () => {
    return (await getPlatform()).canChooseFiles()
  })

  const foldersState = usePickerFolders({
    activeTab,
    folders,
    onTabChange: handleTabChange,
  })

  const upload = usePickerUpload({ request, isEmbedded })
  const addFolderDialog = useBoolean()

  const handleAddOpenChange = (isOpen: boolean): void => {
    addFolderDialog.set(isOpen)
  }

  const activeFolder = foldersState.activeFolder

  usePauseAudioOnUnmount()

  return (
    <>
      <div className="flex size-full min-h-0 flex-col">
        {props.header}

        <PickerTabs
          tabs={pickerTabList(request)}
          folders={folders}
          activeTab={activeTab}
          canAddFolder={canChooseFiles === true}
          onTabChange={handleTabChange}
          onAddFolder={addFolderDialog.on}
          onClose={onClose}
          onDisconnectFolder={foldersState.handleDisconnect}
        />

        <div
          className="mt-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-control glass-control"
          data-landmark="picker-content"
        >
          <PickerContent
            request={request}
            activeTab={activeTab}
            activeFolder={activeFolder}
            upload={upload}
            folderSub={folderSub}
            onFolderNavigate={handleNavigate}
          />
        </div>
      </div>

      <AddFolderDialog
        open={addFolderDialog.value}
        onOpenChange={handleAddOpenChange}
        onAdded={foldersState.handleAdded}
      />
    </>
  )
}
