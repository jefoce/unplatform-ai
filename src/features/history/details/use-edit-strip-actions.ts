'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { editDeleteRules, removeEditVersion } from '@/core/edits/version-delete'
import type { RecordKind } from '@/core/feed/grid-item'
import { isNonEmptyString } from '@/core/guards'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { useHistoryVersionStore, viewedVersionIdOf } from '@/features/shared/history-version-store'
import { isMaskEditVersion } from '@/lib/mask-version-edit'

import { deleteVersion, detachVersion, setCover } from '../actions/edit-version-actions'

interface EditStripActionsParams {
  recordId: string
  recordKind: RecordKind
  stack: EditStack | null
  mutate: () => Promise<unknown>
}

interface EditStripActions {
  pendingDelete: EditVersion | null
  deleteDescription: string
  handleOpen: (versionId: string) => void
  handleSetCover: (version: EditVersion) => Promise<void>
  handleDelete: (version: EditVersion) => void
  handleDetach: (version: EditVersion) => Promise<void>
  handleConfirmDelete: () => Promise<void>
  handleDeleteOpenChange: (isOpen: boolean) => void
}

function deleteDescriptionOf(stack: EditStack | null, version: EditVersion | null): string {
  if (isNil(stack) || isNil(version)) {
    return 'This version has branches. Deleting it moves them to its parent.'
  }

  if (version.hidden === true) {
    return 'This removes only the full model output.'
  }

  if (isMaskEditVersion(version) && editDeleteRules(stack, version.id).childCount > 0) {
    return 'This Mask edit and its full model output are removed together.'
  }

  return 'This version has branches. Deleting it moves them to its parent.'
}

/**
 * Actions for one version strip, including the delete confirmation state.
 */
export function useEditStripActions(params: EditStripActionsParams): EditStripActions {
  const { recordId, recordKind, stack, mutate } = params
  const [pendingDelete, setPendingDelete] = useState<EditVersion | null>(null)

  const handleOpen = (versionId: string) => {
    useHistoryVersionStore.getState().openVersion({ recordId, versionId })
  }

  const handleSetCover = async (version: EditVersion) => {
    const didSet = await setCover({ recordId, versionId: version.id, recordKind })

    if (didSet) {
      await mutate()
    }
  }

  const removeVersion = async (version: EditVersion, hasChildren: boolean) => {
    const isViewed =
      viewedVersionIdOf(recordId, useHistoryVersionStore.getState().viewed) === version.id

    let nextCoverId: string | null = null

    if (isViewed && !isNil(stack)) {
      nextCoverId = removeEditVersion(stack, version.id)?.coverId ?? null
    }

    const didDelete = await deleteVersion({
      recordId,
      versionId: version.id,
      recordKind,
      hasChildren,
    })

    if (didDelete) {
      if (isViewed) {
        if (isNonEmptyString(nextCoverId)) {
          useHistoryVersionStore.getState().openVersion({ recordId, versionId: nextCoverId })
        } else {
          useHistoryVersionStore.getState().clear()
        }
      }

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

    setPendingDelete(version)
  }

  const handleDetach = async (version: EditVersion) => {
    const newId = await detachVersion({ recordId, versionId: version.id, recordKind })

    if (!isNil(newId)) {
      await mutate()
    }
  }

  const handleConfirmDelete = async () => {
    if (isNil(pendingDelete) || isNil(stack)) {
      return
    }

    const hasChildren = editDeleteRules(stack, pendingDelete.id).childCount > 0

    await removeVersion(pendingDelete, hasChildren)
    setPendingDelete(null)
  }

  const handleDeleteOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      setPendingDelete(null)
    }
  }

  const deleteDescription = deleteDescriptionOf(stack, pendingDelete)

  return {
    pendingDelete,
    deleteDescription,
    handleOpen,
    handleSetCover,
    handleDelete,
    handleDetach,
    handleConfirmDelete,
    handleDeleteOpenChange,
  }
}
