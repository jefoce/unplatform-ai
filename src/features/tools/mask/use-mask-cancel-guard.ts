'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { isSameDoc, type MaskDocSnapshot, snapshotDoc } from './mask-doc'
import type { MaskAreasState } from './use-mask-areas'

interface UseMaskCancelGuardParams {
  isOpen: boolean
  areas: MaskAreasState
  activeMask: Uint8Array | null
  onClose: () => void
  onRestoreRefs: () => void
}

export interface MaskCancelGuardState {
  isDiscardOpen: boolean
  onCancel: () => void
  onKeepEditing: () => void
  onDiscard: () => void
}

/**
 * Asks before dropping painted mask changes on cancel or Escape.
 */
export function useMaskCancelGuard(params: UseMaskCancelGuardParams): MaskCancelGuardState {
  const { isOpen, areas, activeMask, onClose, onRestoreRefs } = params
  const snapshotRef = useRef<MaskDocSnapshot | null>(null)
  const latestRef = useRef<MaskDocSnapshot | null>(null)
  const [isDiscardOpen, setIsDiscardOpen] = useState(false)

  useEffect(() => {
    latestRef.current = {
      areas: areas.areas,
      masks: areas.masks,
      activeMask,
      activeId: areas.activeId,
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
    const snapshot = snapshotRef.current

    const current = snapshotDoc({
      areas: areas.areas,
      masks: areas.masks,
      activeMask,
      activeId: areas.activeId,
    })

    if (isNil(snapshot) || isSameDoc(snapshot, current)) {
      onRestoreRefs()
      onClose()

      return
    }

    setIsDiscardOpen(true)
  }

  const handleKeepEditing = () => {
    setIsDiscardOpen(false)
  }

  const handleDiscard = () => {
    const snapshot = snapshotRef.current

    setIsDiscardOpen(false)

    if (!isNil(snapshot)) {
      areas.restore(snapshot)
    }

    onRestoreRefs()
    onClose()
  }

  return {
    isDiscardOpen,
    onCancel: handleCancel,
    onKeepEditing: handleKeepEditing,
    onDiscard: handleDiscard,
  }
}
