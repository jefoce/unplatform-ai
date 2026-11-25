'use client'

import { type KeyboardEvent, useEffect, useState } from 'react'
import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { PixelSize } from '@/core/media/geometry'
import type { ModelInstallView } from '@/core/models/model-types'
import { RESTORE_KINDS } from '@/core/tools/restore'
import { readLocal, writeLocal } from '@/lib/local-store'

import type { ToolPanelProps } from './panels/types'
import { useRestorePanel } from './panels/use-restore-panel'
import { isGrayPixels } from './restore/color-gate'
import { RestoreCustomRows } from './restore-custom-rows'
import { RESTORE_ROWS, type RestoreKind, RestoreRows } from './restore-rows'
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

function visibleKindsOf(models: ModelInstallView[]): RestoreKind[] {
  const isDenoiseInstalled = models.some((entry) => {
    return entry.id === RESTORE_ROWS.denoise.modelId && entry.state === 'installed'
  })

  return RESTORE_KINDS.filter((rowKind) => {
    return rowKind !== 'denoise' || isDenoiseInstalled
  })
}

/**
 * One Restore row per engine, each with a title and one-line description.
 */
export function RestorePanel(props: ToolPanelProps) {
  const { item, versionId } = props

  const {
    isRunning,
    runRestore,
    handleDownload,
    isDownloading,
    runMessage,
    sources,
    customSource,
    handleCustomSelect,
    handleBuiltinSelect,
    extraOptions,
    optionValues,
    handleOptionChange,
  } = useRestorePanel({ item, versionId, onClose: props.onClose })

  const resultSize = sizeOf(item)
  const [kind, setKind] = useState<RestoreKind>(initialKind)
  const [hasColor, setHasColor] = useState(false)
  const models = useBuiltinModels()

  const visibleKinds = visibleKindsOf(models)

  const isKindVisible = visibleKinds.includes(kind)
  const selectedKind = isKindVisible ? kind : 'faces'

  useEffect(() => {
    return grayFromImageSrc(item.mediaSrc, (isGray) => {
      setHasColor(!isGray)
    })
  }, [item.mediaSrc])

  const handleSelect = (next: RestoreKind) => {
    handleBuiltinSelect()
    setKind(next)
    writeLocal(RESTORE_CHOICE_KEY, next)
  }

  const isPrimaryDisabled =
    isRunning || (isNil(customSource) && selectedKind === 'colorize' && hasColor)

  const handlePrimary = () => {
    runRestore(selectedKind)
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
        hasCustomSelection={!isNil(customSource)}
        hasColor={hasColor}
        isRunning={isRunning}
        isDownloading={isDownloading}
        onSelect={handleSelect}
        onDownload={handleDownload}
      />

      <RestoreCustomRows
        sources={sources}
        selectedSource={customSource}
        onSelect={handleCustomSelect}
        extraOptions={extraOptions}
        optionValues={optionValues}
        onOptionChange={handleOptionChange}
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
