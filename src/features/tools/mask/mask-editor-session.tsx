'use client'

import { isNil } from 'lodash-es'

import { CleanUpBody } from '@/features/tools/clean-up/clean-up-body'
import { Modal } from '@/ui/Modal'

import { MaskEditBody } from './mask-edit-body'
import type { MaskEditorRequest } from './mask-editor-store'
import { useMaskEditor } from './use-mask-editor'

const MODAL_CLASSES =
  'flex h-[calc(100vh-48px)] max-h-275 w-[calc(100vw-48px)] max-w-450 flex-col overflow-hidden glass p-3 linux:bg-page-2'

interface MaskEditorSessionProps {
  request: MaskEditorRequest | null
}

/**
 * One editor session, remounted per open so local tool state never carries over.
 */
export function MaskEditorSession(props: MaskEditorSessionProps) {
  const { request } = props
  const editor = useMaskEditor(request)
  const label = editor.mode === 'clean-up' ? 'Clean up' : 'Mask editor'

  const handleOpenChange = (isOpen: boolean): void => {
    if (!isOpen) {
      editor.onCancel()
    }
  }

  return (
    <Modal
      open={!isNil(request)}
      onOpenChange={handleOpenChange}
      label={label}
      className={MODAL_CLASSES}
    >
      {editor.mode === 'clean-up' && <CleanUpBody editor={editor} />}
      {editor.mode !== 'clean-up' && <MaskEditBody editor={editor} />}
    </Modal>
  )
}
