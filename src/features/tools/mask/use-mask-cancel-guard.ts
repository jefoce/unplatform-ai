'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { isEditorPortalTarget } from '@/lib/events'
import { confirmAction } from '@/ui/confirm'

import { isSameDoc, type MaskDocSnapshot, snapshotDoc } from './mask-doc'
import type { MaskAreasState } from './use-mask-areas'

interface UseMaskCancelGuardParams {
  isOpen: boolean
  isApplying: boolean
  areas: MaskAreasState
  activeMask: Uint8Array | null
  onCancelApply: () => void
  onClose: () => void
  onRestoreRefs: () => void
}

export interface MaskCancelGuardState {
  onCancel: () => void
}

function refIds(): string[] {
  return useMaskRefsStore.getState().items.map((item) => {
    return item.id
  })
}

function useCancelOnEscape(params: CancelOnEscapeParams): void {
  const { isOpen, onCancel } = params
  const cancelRef = useRef(onCancel)

  useEffect(() => {
    cancelRef.current = onCancel
  })

  useEffect(() => {
    if (!isOpen) {
      return
    }

    // Radix layers above the dialog read Escape first, so the editor cancels
    // here unless the key belongs to a portal popover or field on top of it.
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return
      }

      if (isEditorPortalTarget(event.target)) {
        return
      }

      event.preventDefault()
      event.stopPropagation()
      cancelRef.current()
    }

    window.addEventListener('keydown', handleKeyDown, { capture: true })

    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true })
    }
  }, [isOpen])
}

interface CancelOnEscapeParams {
  isOpen: boolean
  onCancel: () => void
}

/**
 * Asks before dropping painted mask changes on cancel or Escape.
 */
export function useMaskCancelGuard(params: UseMaskCancelGuardParams): MaskCancelGuardState {
  const { isOpen, isApplying, areas, activeMask, onCancelApply, onClose, onRestoreRefs } = params
  const snapshotRef = useRef<MaskDocSnapshot | null>(null)
  const latestRef = useRef<MaskDocSnapshot | null>(null)

  useEffect(() => {
    latestRef.current = {
      areas: areas.areas,
      masks: areas.masks,
      activeMask,
      activeId: areas.activeId,
      refs: refIds(),
    }
  })

  useEffect(() => {
    if (!isOpen) {
      snapshotRef.current = null

      return
    }

    if (!isNil(snapshotRef.current) || !areas.isReady) {
      return
    }

    const source = latestRef.current

    if (!isNil(source)) {
      snapshotRef.current = snapshotDoc(source)
    }
  }, [isOpen, areas.isReady])

  const handleCancel = () => {
    // Escape during an apply cancels the save, not a set of edits that is
    // already being committed.
    if (isApplying) {
      onCancelApply()
      onRestoreRefs()
      onClose()

      return
    }

    const snapshot = snapshotRef.current

    const current = snapshotDoc({
      areas: areas.areas,
      masks: areas.masks,
      activeMask,
      activeId: areas.activeId,
      refs: refIds(),
    })

    if (isNil(snapshot) || isSameDoc(snapshot, current)) {
      onRestoreRefs()
      onClose()

      return
    }

    void confirmAction({
      title: 'Discard changes?',
      message: 'Your mask edits since opening will be lost.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    }).then((isDiscarded) => {
      if (!isDiscarded) {
        return
      }

      areas.restore(snapshot)
      onRestoreRefs()
      onClose()
    })
  }

  useCancelOnEscape({ isOpen, onCancel: handleCancel })

  return { onCancel: handleCancel }
}
