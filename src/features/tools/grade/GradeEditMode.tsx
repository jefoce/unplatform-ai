'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import { useEditorDragStore } from '@/features/shared/editor-open-store'
import { Modal } from '@/ui/Modal'

import { cancelGradeEditor, useGradeEditorStore } from './grade-editor-store'
import { GradeView } from './GradeView'

const MODAL_CLASSES =
  'h-[calc(100vh-48px)] max-h-275 w-[calc(100vw-48px)] max-w-450 overflow-hidden glass p-3 linux:bg-page-2'

const NO_BACKDROP = { kind: 'gradient', seed: 'grade' } as const

function handleOpenChange(isOpen: boolean): void {
  if (!isOpen) {
    cancelGradeEditor()
  }
}

/**
 * Grade for an input without a card on show, in a modal like the item viewer.
 * History items show Grade inside their own viewer instead.
 */
export function GradeEditMode() {
  const request = useGradeEditorStore((state) => {
    return state.request
  })

  useEffect(() => {
    if (isNil(request)) {
      return
    }

    const setEditorOpen = useEditorDragStore.getState().setEditorOpen

    setEditorOpen(true)

    return () => {
      setEditorOpen(false)
    }
  }, [request])

  if (isNil(request) || request.host !== 'modal') {
    return null
  }

  return (
    <Modal
      open
      onOpenChange={handleOpenChange}
      label="Adjust"
      ignoreOutside
      backdropClassName="bg-scrim"
      showClose
      className={MODAL_CLASSES}
    >
      <GradeView backdrop={NO_BACKDROP} />
    </Modal>
  )
}
