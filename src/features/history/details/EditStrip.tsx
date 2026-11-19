'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { editDeleteRules, flattenVersionTree } from '@/core/edits/version-tree'
import type { RecordKind } from '@/core/feed/grid-item'
import type { EditVersion } from '@/core/schemas/edit-stack'

import { DeleteConfirm } from '../actions/DeleteConfirm'
import { deleteVersion, detachVersion, setCover } from '../actions/edit-version-actions'
import { EditStripList } from './EditStripList'
import { useEditStack } from './use-edit-stack'

interface EditStripProps {
  recordId: string
  recordKind: RecordKind
}

/**
 * Version list for one history card, oldest first and indented by branch.
 */
export function EditStrip(props: EditStripProps) {
  const { recordId, recordKind } = props
  const { stack, mutate } = useEditStack(recordId)
  const [pendingDelete, setPendingDelete] = useState<EditVersion | null>(null)

  if (isNil(stack) || stack.versions.length < 2) {
    return null
  }

  const rows = flattenVersionTree(stack.versions)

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

  return (
    <div className="mt-3 border-t border-divider pt-2" data-edit-strip="">
      <p className="px-2 pb-1 text-xxs font-medium tracking-wider text-fg-3 uppercase">Versions</p>
      <EditStripList
        rows={rows}
        coverId={stack.coverId}
        onSetCover={handleSetCover}
        onDelete={handleDelete}
        onDetach={handleDetach}
      />
      <DeleteConfirm
        open={!isNil(pendingDelete)}
        onOpenChange={handleDeleteOpenChange}
        label="Delete version"
        title="Delete version?"
        description="This version has branches. Deleting it moves them to its parent."
        successMessage={null}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
