'use client'

import { type KeyboardEvent, useEffect, useState } from 'react'
import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { PixelSize } from '@/core/media/geometry'
import { RESTORE_KINDS } from '@/core/tools/restore'
import { RESTORE_NO_FACES_MESSAGE } from '@/core/tools/restore-gate'
import { startModelDownload } from '@/lib/api/models'
import { readLocal, writeLocal } from '@/lib/local-store'
import { toastError } from '@/lib/notify'

import type { ToolPanelProps } from './panels/types'
import { useRestorePanel } from './panels/use-restore-panel'
import { isGrayPixels } from './restore/color-gate'
import { RESTORE_ROWS, type RestoreKind,RestoreRows } from './restore-rows'
import { sizeOf } from './tool-item-meta'
import { ToolPanelFooter } from './tool-panel-footer'
import { handleToolPanelKey } from './tool-panel-keys'
import { useBuiltinModels } from './use-builtin-models'

const RESTORE_CHOICE_KEY = 'tool.restore.kind'
const RestoreChoiceSchema = z.enum(RESTORE_KINDS)
const RESTORE_THUMB_PX = 64
const RGBA_CHANNELS = 4

function initialKind(): RestoreKind {
  const stored = readLocal(RESTORE_CHOICE_KEY, RestoreChoiceSchema)

  return stored.value ?? 'faces'
}

function grayFromImageSrc(imageSrc: string, onResult: (isGray: boolean) => void): () => void {
  const image = new Image()

  image.onload = () => {
    const canvas = document.createElement('canvas')

    canvas.width = RESTORE_THUMB_PX
    canvas.height = RESTORE_THUMB_PX

    const context = canvas.getContext('2d')

    if (isNil(context)) {
      return
    }

    context.drawImage(image, 0, 0, RESTORE_THUMB_PX, RESTORE_THUMB_PX)
    const pixels = context.getImageData(0, 0, RESTORE_THUMB_PX, RESTORE_THUMB_PX)

    onResult(isGrayPixels({ data: pixels.data, channels: RGBA_CHANNELS }))
  }

  image.src = imageSrc

  return () => {
    image.onload = null
  }
}

function resultLabelFor(size: PixelSize | null): string {
  if (isNil(size)) {
    return '—'
  }

  return `${String(size.width)} × ${String(size.height)}`
}

/**
 * One Restore row per engine, each with a title and one-line description.
 */
export function RestorePanel(props: ToolPanelProps) {
  const { item, versionId } = props
  const { isRunning, handleRun, handleModelDownloaded } = useRestorePanel({ item, versionId })
  const resultSize = sizeOf(item)
  const [kind, setKind] = useState<RestoreKind>(initialKind)
  const [hasColor, setHasColor] = useState(false)
  const [isDownloading, setIsDownloading] = useState(false)
  const [runMessage, setRunMessage] = useState<string | null>(null)
  const models = useBuiltinModels()

  const isDenoiseInstalled = models.some((entry) => {
    return entry.id === RESTORE_ROWS.denoise.modelId && entry.state === 'installed'
  })

  const visibleKinds = RESTORE_KINDS.filter((rowKind) => {
    return rowKind !== 'denoise' || isDenoiseInstalled
  })

  const isKindVisible = visibleKinds.includes(kind)
  const selectedKind = isKindVisible ? kind : 'faces'

  useEffect(() => {
    return grayFromImageSrc(item.mediaSrc, (isGray) => {
      setHasColor(!isGray)
    })
  }, [item.mediaSrc])

  const handleSelect = (next: RestoreKind) => {
    setKind(next)
    writeLocal(RESTORE_CHOICE_KEY, next)
  }

  const handleDownload = async (modelId: string) => {
    setIsDownloading(true)

    try {
      await startModelDownload(modelId)
      handleModelDownloaded()
    } catch (error) {
      toastError(error)
    } finally {
      setIsDownloading(false)
    }
  }

  const isPrimaryDisabled = isRunning || (selectedKind === 'colorize' && hasColor)

  const handlePrimary = () => {
    void handleRun(selectedKind, null).then((result) => {
      if (isNil(result)) {
        return
      }

      if (result.record.outcome === 'no-faces') {
        setRunMessage(result.record.message ?? RESTORE_NO_FACES_MESSAGE)

        return
      }

      props.onClose()
    })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    handleToolPanelKey({ event, onClose: props.onClose, onPrimary: handlePrimary })
  }

  return (
    <div data-restore-panel className="space-y-3" onKeyDown={handleKeyDown}>
      <RestoreRows
        kinds={visibleKinds}
        models={models}
        selectedKind={selectedKind}
        hasColor={hasColor}
        isRunning={isRunning}
        isDownloading={isDownloading}
        onSelect={handleSelect}
        onDownload={handleDownload}
      />

      {!isNil(runMessage) && (
        <p data-restore-message className="text-xxs text-fg-2">
          {runMessage}
        </p>
      )}

      <p className="text-xxs text-fg-3">Result {resultLabelFor(resultSize)}</p>

      <ToolPanelFooter
        primaryLabel="Restore"
        isPrimaryDisabled={isPrimaryDisabled}
        onCancel={props.onClose}
        onPrimary={handlePrimary}
      />
    </div>
  )
}
