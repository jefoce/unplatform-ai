'use client'

import { X } from 'lucide-react'

import type { UploadItem } from '@/core/schemas/upload-item'
import { PickerBody } from '@/features/media-picker/picker/PickerBody'
import type { PickerRequest } from '@/features/media-picker/picker/store'
import { Modal } from '@/ui/Modal'

import { ToolButton } from './ToolButton'

interface VoicePickerProps {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onPick: (upload: UploadItem) => void
}

/** The file picker of the other tabs with audio only: uploads, connected folders and new files. */
export function VoicePicker(props: VoicePickerProps) {
  const { isOpen } = props

  const handleClose = () => {
    props.onOpenChange(false)
  }

  const handlePick = (upload: UploadItem) => {
    props.onOpenChange(false)
    props.onPick(upload)
  }

  const request: PickerRequest = {
    id: 0,
    openerKey: 'scene:voice',
    kinds: ['audio'],
    single: true,
    anchor: null,
    mode: { kind: 'pick', onPick: handlePick },
  }

  return (
    <Modal
      open={isOpen}
      onOpenChange={props.onOpenChange}
      label="Choose a voice"
      className="flex h-[min(620px,80vh)] flex-col bg-page-2 p-2"
    >
      <PickerBody
        variant="embedded"
        request={request}
        header={
          <div className="flex h-10 shrink-0 items-center justify-between pl-2">
            <h2 className="text-sm font-semibold text-fg">Choose a voice</h2>
            <ToolButton label="Close" onClick={handleClose}>
              <X size={16} aria-hidden />
            </ToolButton>
          </div>
        }
      />
    </Modal>
  )
}
