'use client'

import { useEffect, useState } from 'react'
import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { PixelSize } from '@/core/media/geometry'
import { RESTORE_KINDS } from '@/core/tools/restore'
import { isGrayThumbnail } from '@/core/tools/restore-gate'
import { moveLocal, readLocal, writeLocal } from '@/lib/local-store'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '@/lib/storage-keys'

import { toolPanelClass, toolRunLabel } from './panel-layout'
import type { ToolPanelProps } from './panels/types'
import { useRestorePanel } from './panels/use-restore-panel'
import { RestoreCustomRows } from './restore-custom-rows'
import { type RestoreKind, RestoreRows } from './restore-rows'
import { RestoreStatus } from './restore-status'
import { sizeOf } from './tool-item-meta'
import { toolOptionsKey } from './tool-options-key'
import { ToolPanelFooter } from './tool-panel-footer'
import { useBuiltinModels } from './use-builtin-models'
import { useToolPanelKeyDown } from './use-panel-keydown'

const RESTORE_CHOICE_KEY = STORAGE_KEYS.restoreKind
const RestoreChoiceSchema = z.enum(RESTORE_KINDS)
const RESTORE_THUMB_PX = 64
const RGBA_CHANNELS = 4

moveLocal(LEGACY_STORAGE_KEYS.restoreKind, RESTORE_CHOICE_KEY)

const RESTORE_TITLES: Record<RestoreKind, string> = {
  faces: 'Faces',
  denoise: 'Denoise',
  colorize: 'Colorize',
}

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

    onResult(isGrayThumbnail({ data: new Uint8Array(pixels.data), channels: RGBA_CHANNELS }))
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
function selectedRestoreKind(kind: RestoreKind): RestoreKind {
  if (RESTORE_KINDS.includes(kind)) {
    return kind
  }

  return 'faces'
}

function useHasColor(mediaSrc: string): boolean {
  const [hasColor, setHasColor] = useState(false)

  useEffect(() => {
    return grayFromImageSrc(mediaSrc, (isGray) => {
      setHasColor(!isGray)
    })
  }, [mediaSrc])

  return hasColor
}

export function RestorePanel(props: ToolPanelProps) {
  const { item, versionId } = props

  const {
    isRunning,
    runRestore,
    download,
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
  const hasColor = useHasColor(item.mediaSrc)
  const models = useBuiltinModels()

  const selectedKind = selectedRestoreKind(kind)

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

  const handleKeyDown = useToolPanelKeyDown(props.onClose, handlePrimary)

  const optionsKey = toolOptionsKey([
    selectedKind,
    customSource?.endpointId,
    customSource?.modelId,
    optionValues,
  ])

  return (
    <div
      data-restore-panel
      className={toolPanelClass({ layout: props.layout, panel: 'w-72 space-y-3' })}
      onKeyDown={handleKeyDown}
    >
      <RestoreRows
        kinds={RESTORE_KINDS}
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

      <RestoreStatus
        message={runMessage}
        downloadTitle={`Download ${RESTORE_TITLES[selectedKind]} model?`}
        download={download}
        resultLabel={resultLabelFor(resultSize)}
      />

      <ToolPanelFooter
        primaryLabel={toolRunLabel({ ...props, label: 'Restore' })}
        isPrimaryDisabled={isPrimaryDisabled}
        optionsKey={optionsKey}
        onCancel={props.onClose}
        onPrimary={handlePrimary}
      />
    </div>
  )
}
