'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import { useEditorDragStore } from '@/features/shared/editor-open-store'
import {
  clearMaskEditorRequest,
  useMaskEditorRequestStore,
} from '@/features/shared/mask-editor-request'
import { CleanUpBody } from '@/features/tools/clean-up/clean-up-body'
import { Modal } from '@/ui/Modal'

import { MaskEditBody } from './mask-edit-body'
import { closeMaskEditor, openUploadMaskEditor, useMaskEditorStore } from './mask-editor-store'
import { useMaskEditor } from './use-mask-editor'

const MODAL_CLASSES =
  'flex h-[calc(100vh-48px)] max-h-275 w-[calc(100vw-48px)] max-w-450 flex-col overflow-hidden glass p-3 linux:bg-page-2'

function handleOpenChange(isOpen: boolean): void {
  if (!isOpen) {
    closeMaskEditor()
  }
}

/**
 * Full mask editor opened from a record or an alpha version.
 */
export function MaskEditMode() {
  const request = useMaskEditorStore((state) => {
    return state.request
  })

  const editor = useMaskEditor(request)

  const pending = useMaskEditorRequestStore((state) => {
    return state.request
  })

  useEffect(() => {
    if (isNil(pending)) {
      return
    }

    openUploadMaskEditor(pending)
    clearMaskEditorRequest()
  }, [pending])

  useEffect(() => {
    const setEditorOpen = useEditorDragStore.getState().setEditorOpen

    setEditorOpen(!isNil(request))

    return () => {
      setEditorOpen(false)
    }
  }, [request])

  const label = editor.mode === 'clean-up' ? 'Clean up' : 'Mask editor'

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
