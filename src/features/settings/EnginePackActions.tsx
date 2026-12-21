'use client'

import type { EnginePackView } from '@/core/engines/engine-types'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'
import { confirmAction } from '@/ui/confirm'

interface EnginePackActionsProps {
  pack: EnginePackView
  onDownload: (id: string) => Promise<void>
  onCancel: (id: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
}

/**
 * Download, cancel and delete controls for one engine pack.
 */
export function EnginePackActions(props: EnginePackActionsProps) {
  const { pack } = props

  const download = useAsyncAction(async () => {
    await props.onDownload(pack.id)
  })

  const cancellation = useAsyncAction(async () => {
    await props.onCancel(pack.id)
  })

  const removal = useAsyncAction(async () => {
    await props.onDelete(pack.id)
  })

  const handleDownload = (): void => {
    void download.run()
  }

  const handleCancel = (): void => {
    void cancellation.run()
  }

  const handleDelete = (): void => {
    void confirmAction({
      title: `Delete ${pack.name}?`,
      message: 'Frees the engine pack files on disk. You can download it again.',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      tone: 'danger',
    }).then((isConfirmed) => {
      if (isConfirmed) {
        void removal.run()
      }
    })
  }

  const isInstalled = pack.state === 'installed'
  const isActive = pack.state === 'downloading' || pack.state === 'verifying'

  return (
    <div className="flex shrink-0 gap-2">
      {!isActive && !isInstalled && (
        <Button size="sm" variant="soft" loading={download.isRunning} onClick={handleDownload}>
          Download
        </Button>
      )}
      {isActive && (
        <Button size="sm" variant="soft" loading={cancellation.isRunning} onClick={handleCancel}>
          Cancel
        </Button>
      )}
      {isInstalled && (
        <Button size="sm" variant="danger" loading={removal.isRunning} onClick={handleDelete}>
          Delete
        </Button>
      )}
    </div>
  )
}
