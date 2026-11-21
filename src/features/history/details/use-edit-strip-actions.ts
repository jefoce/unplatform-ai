'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { editDeleteRules } from '@/core/edits/version-tree'
import type { RecordKind } from '@/core/feed/grid-item'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'

import { deleteVersion, detachVersion, setCover } from '../actions/edit-version-actions'

interface EditStripActionsParams {
  recordId: string
  recordKind: RecordKind
  stack: EditStack | null
  mutate: () => Promise<unknown>
}

interface EditStripActions {
  pendingDelete: EditVersion | null
  handleOpen: (version: EditVersion) => void
  handleSetCover: (version: EditVersion) => Promise<void>
  handleDelete: (version: EditVersion) => void
  handleDetach: (version: EditVersion) => Promise<void>
  handleConfirmDelete: () => Promise<void>
  handleDeleteOpenChange: (isOpen: boolean) => void
}

/**
 * Actions for one version strip, including the delete confirmation state.
 */
export function useEditStripActions(params: EditStripActionsParams): EditStripActions {
  const { recordId, recordKind, stack, mutate } = params
  const [pendingDelete, setPendingDelete] = useState<EditVersion | null>(null)

  const handleOpen = (version: EditVersion) => {
    useHistoryVersionStore.getState().openVersion({ recordId, versionId: version.id })
  }

  const handleSetCover = async (version: EditVersion) => {
    const didSet = await setCover({ recordId, versionId: version.id, recordKind })

    if (didSet) {
      await mutate()
    }
  }

  const removeVersion = async (version: EditVersion, hasChildren: boolean) => {
    const didDelete = await deleteVersion({
      recordId,
      versionId: version.id,
      recordKind,
      hasChildren,
    })

    if (didDelete) {
      await mutate()
    }
  }

  const handleDelete = (version: EditVersion) => {
    if (isNil(stack)) {
      return
    }

    const rules = editDeleteRules(stack, version.id)

    if (!rules.canDelete) {
      return
    }

    if (rules.requiresConfirm) {
      setPendingDelete(version)

      return
    }

    void removeVersion(version, false)
  }

  const handleDetach = async (version: EditVersion) => {
    const newId = await detachVersion({ recordId, versionId: version.id, recordKind })

    if (!isNil(newId)) {
      await mutate()
    }
  }

  const handleConfirmDelete = async () => {
    if (isNil(pendingDelete)) {
      return
    }

    await removeVersion(pendingDelete, true)
    setPendingDelete(null)
  }

  const handleDeleteOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      setPendingDelete(null)
    }
  }

  return {
    pendingDelete,
    handleOpen,
    handleSetCover,
    handleDelete,
    handleDetach,
    handleConfirmDelete,
    handleDeleteOpenChange,
  }
}
