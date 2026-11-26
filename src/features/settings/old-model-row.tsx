'use client'

import { useState } from 'react'

import type { OldModelFile } from '@/core/models/model-types'
import { formatBytes } from '@/lib/format'
import { toastError } from '@/lib/notify'
import { Button } from '@/ui/Button'
import { confirmAction } from '@/ui/confirm'

interface OldModelRowProps {
  model: OldModelFile
  onRemove: (id: string) => Promise<void>
  onRemoved: () => Promise<void>
}

/**
 * One stale model folder with a confirmed Remove action.
 */
export function OldModelRow(props: OldModelRowProps) {
  const { model } = props
  const [isRemoving, setIsRemoving] = useState(false)

  const handleRemove = async () => {
    const isConfirmed = await confirmAction({
      title: `Remove ${model.id}?`,
      message: `This deletes ${formatBytes(model.bytes)} from the models folder.`,
      confirmLabel: 'Remove',
      cancelLabel: 'Cancel',
      tone: 'danger',
    })

    if (!isConfirmed) {
      return
    }

    setIsRemoving(true)

    try {
      await props.onRemove(model.id)
      await props.onRemoved()
    } catch (error) {
      toastError(error, 'Could not remove the old model')
    } finally {
      setIsRemoving(false)
    }
  }

  return (
    <div
      data-old-model-row={model.id}
      className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2"
    >
      <div className="min-w-0">
        <p className="truncate text-xs text-fg">{model.id}</p>
        <p className="text-xxs text-fg-3">{formatBytes(model.bytes)}</p>
      </div>

      <Button variant="ghost" size="sm" loading={isRemoving} onClick={handleRemove}>
        Remove
      </Button>
    </div>
  )
}
