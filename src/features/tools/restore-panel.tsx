'use client'

import { useEffect, useState } from 'react'
import { isNil } from 'lodash-es'
import { z } from 'zod'

import { RESTORE_KINDS, type RestoreKind } from '@/core/tools/restore'
import { isGrayThumbnail } from '@/core/tools/restore-gate'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { HistoryItem } from '@/lib/feed/output-items'
import { moveLocal, readLocal, writeLocal } from '@/lib/local-store'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '@/lib/storage-keys'

import { ModelOptionList } from './model-option-list'
import { TOOL_PANEL_ROOMY_CLASSES, toolPanelClass, toolRunLabel } from './panel-layout'
import { PanelToolOptions } from './panel-tool-options'
import type { ToolPanelProps } from './panels/types'
import { useRestorePanel } from './panels/use-restore-panel'
import { selectRestoreModel, useRestoreOptionSources } from './restore-options'
import { RestoreStatus } from './restore-status'
import { sizeOf } from './tool-item-meta'
import { toolOptionsKey } from './tool-options-key'
import { ToolPanelFooter } from './tool-panel-footer'
import { toolSourceKeyOrNull } from './tool-sources'
import { useToolPanelKeyDown } from './use-panel-keydown'

const RESTORE_CHOICE_KEY = STORAGE_KEYS.restoreKind
const RestoreChoiceSchema = z.enum(RESTORE_KINDS)
const RESTORE_THUMB_PX = 64
const RGBA_CHANNELS = 4

moveLocal(LEGACY_STORAGE_KEYS.restoreKind, RESTORE_CHOICE_KEY)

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

/**
 * One Restore row per engine, each with a title and one-line description.
 */
function selectedRestoreKind(kind: RestoreKind): RestoreKind {
  if (RESTORE_KINDS.includes(kind)) {
    return kind
  }

  return 'faces'
}

/**
 * Still image the gray check reads. A video uses its poster thumb: WebKit decodes
 * an MP4 handed to an <img>, which loads and decodes the whole clip on the main
 * thread and froze the desktop viewer when Restore opened on a video.
 */
export function grayCheckSrc(
  item: Pick<HistoryItem, 'recordKind' | 'mediaSrc' | 'thumbSrc'>,
): string {
  if (item.recordKind === 'video') {
    return item.thumbSrc
  }

  return item.mediaSrc
}

function useHasColor(imageSrc: string): boolean {
  const [hasColor, setHasColor] = useState(false)

  useEffect(() => {
    if (imageSrc === '') {
      return
    }

    return grayFromImageSrc(imageSrc, (isGray) => {
      setHasColor(!isGray)
    })
  }, [imageSrc])

  return hasColor
}

interface UseRestorePickerOptionsParams {
  sources: ToolAvailabilityEntry[]
  hasColor: boolean
  media: 'image' | 'video'
  customSource: ToolAvailabilityEntry | null
}

function useRestorePickerOptions(params: UseRestorePickerOptionsParams) {
  const { sources, hasColor, media, customSource } = params
  const [kind, setKind] = useState<RestoreKind>(initialKind)
  const selectedKind = selectedRestoreKind(kind)

  const selectKind = (nextKind: RestoreKind): void => {
    setKind(nextKind)
    writeLocal(RESTORE_CHOICE_KEY, nextKind)
  }

  const optionSources = useRestoreOptionSources({
    sources,
    media,
    hasColor,
    isEnabled: true,
  })

  const builtinSource = optionSources.find((source) => {
    return source.engine === 'builtin' && source.tier === selectedKind
  })

  return {
    selectedKind,
    optionSources,
    activeSource: customSource ?? builtinSource ?? null,
    selectKind,
  }
}

export function RestorePanel(props: ToolPanelProps) {
  const { item, versionId } = props

  const {
    runRestore,
    download,
    handleDownload,
    runMessage,
    sources,
    customSource,
    priceUsd,
    handleCustomSelect,
    handleBuiltinSelect,
    extraOptions,
    optionValues,
    handleOptionChange,
  } = useRestorePanel({ item, versionId, onClose: props.onClose })

  const hasColor = useHasColor(grayCheckSrc(item))

  const { selectedKind, optionSources, activeSource, selectKind } = useRestorePickerOptions({
    sources,
    hasColor,
    media: item.recordKind,
    customSource,
  })

  const handleModelSelect = (key: string): void => {
    selectRestoreModel({
      key,
      optionSources,
      onBuiltin: handleBuiltinSelect,
      onCustom: handleCustomSelect,
      onKind: selectKind,
    })
  }

  const isPrimaryDisabled = isNil(customSource) && selectedKind === 'colorize' && hasColor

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
      className={toolPanelClass({ layout: props.layout, panel: TOOL_PANEL_ROOMY_CLASSES })}
      onKeyDown={handleKeyDown}
    >
      <ModelOptionList
        label="Restore engines"
        sources={optionSources}
        activeKey={toolSourceKeyOrNull(activeSource)}
        onSelect={handleModelSelect}
        onDownload={handleDownload}
      />

      <PanelToolOptions
        options={extraOptions}
        values={optionValues}
        onChange={handleOptionChange}
      />

      <RestoreStatus
        kind={selectedKind}
        resultSize={sizeOf(item)}
        message={runMessage}
        download={download}
      />

      <ToolPanelFooter
        primaryLabel={toolRunLabel({ ...props, label: 'Restore' })}
        isPrimaryDisabled={isPrimaryDisabled}
        priceUsd={priceUsd}
        optionsKey={optionsKey}
        onCancel={props.onClose}
        onPrimary={handlePrimary}
      />
    </div>
  )
}
