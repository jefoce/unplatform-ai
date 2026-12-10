'use client'

import { useId } from 'react'
import { isNil } from 'lodash-es'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { GridItem } from '@/core/feed/grid-item'
import { isNonEmptyString } from '@/core/guards'
import type { MediaDragPayload } from '@/core/media/drag-payload'
import type { EditStack } from '@/core/schemas/edit-stack'
import { ReferenceVersionChip } from '@/features/media-picker/references/ReferenceVersionChip'
import { useRecordVersions } from '@/features/media-picker/references/use-record-versions'
import { MediaTileControls } from '@/features/media-picker/tiles/MediaTileControls'
import { MediaTilePreview } from '@/features/media-picker/tiles/MediaTilePreview'
import {
  PICKER_TILE_CLASSES,
  SELECTED_TILE_CLASSES,
} from '@/features/media-picker/tiles/tile-classes'
import { openPreview, type PreviewItem } from '@/features/preview/preview-store'
import { thumbUrl } from '@/lib/api/media-urls'
import { cn } from '@/lib/cn'
import { openRecordAtVersion } from '@/lib/open-record-at-version'
import { Tooltip } from '@/ui/Tooltip'
import { usePointerDrag } from '@/ui/use-pointer-drag'

import {
  closeMediaPicker,
  outputKey,
  type PickerOutputCandidate,
  type PickerOutputMode,
  useMediaPickerStore,
} from './store'
import { useGenerationVersion } from './use-generation-version'

interface GenerationTileProps {
  item: GridItem
  modeKind: 'pick' | 'toggle'
  output?: PickerOutputMode
}

function candidateOf(item: GridItem, versionId: string | null): PickerOutputCandidate {
  let outputId: string | null = null

  if (item.recordKind === 'image') {
    outputId = item.id
  }

  return {
    recordId: item.recordId,
    outputId,
    recordKind: item.recordKind,
    favorite: item.favorite,
    versionId: versionId ?? undefined,
  }
}

interface BlockedReasonParams {
  item: GridItem
  output: PickerOutputMode | undefined
  versionId: string | null
}

function blockedReason(params: BlockedReasonParams): string | null {
  const { item, output, versionId } = params

  if (!item.canSelect) {
    return 'Not ready yet'
  }

  if (isNil(output)) {
    return 'Not available here'
  }

  return output.canAdd?.(candidateOf(item, versionId)) ?? null
}

interface ShownAlphaParams {
  item: GridItem
  versionId: string | null
  stack: EditStack | null
}

/**
 * Alpha of the version the tile shows, else the cover.
 */
function shownAlphaOf(params: ShownAlphaParams): boolean {
  const { item, versionId, stack } = params

  if (isNil(versionId) || isNil(stack)) {
    return item.hasAlpha
  }

  const shown = stack.versions.find((version) => {
    return version.id === versionId
  })

  return shown?.hasAlpha ?? item.hasAlpha
}

function thumbSrcOf(item: GridItem, versionId: string | null): string {
  if (isNil(versionId)) {
    return item.thumbSrc
  }

  return thumbUrl({ ref: editCoverRef({ recordId: item.recordId, versionId }) })
}

function dragPayloadOf(item: GridItem, versionId: string | null): MediaDragPayload | null {
  if (item.recordKind !== 'image' || isNil(item.id)) {
    return null
  }

  return {
    kind: 'output',
    recordId: item.recordId,
    outputId: item.id,
    versionId: versionId ?? undefined,
  }
}

function previewItemOf(item: GridItem): PreviewItem {
  const isVideo = item.recordKind === 'video'
  const ext = isVideo ? '.mp4' : '.png'
  const mime = isVideo ? 'video/mp4' : 'image/png'

  return {
    id: item.id,
    source: 'file',
    kind: item.recordKind,
    mime,
    ext,
    originalName: `${item.modelTitle} generation`,
    sizeBytes: 0,
    createdAt: item.createdAt,
    width: item.width ?? undefined,
    height: item.height ?? undefined,
    previewRef: item.previewRef,
  }
}

interface PreviewGenerationParams {
  item: GridItem
  versionId: string | null
}

/**
 * Opens the selected version in the viewer, else the media preview.
 */
function previewGeneration(params: PreviewGenerationParams): void {
  const { item, versionId } = params

  if (!isNil(versionId)) {
    openRecordAtVersion({ recordId: item.recordId, versionId, kind: item.recordKind })
    closeMediaPicker()

    return
  }

  openPreview({ items: [previewItemOf(item)], index: 0 })
}

/**
 * One generation tile in the picker, image output or video record.
 */
export function GenerationTile(props: GenerationTileProps) {
  const { item, modeKind, output } = props
  const version = useGenerationVersion(item.recordId)
  const stack = useRecordVersions(item.recordId, !isNil(version.versionId))
  const hasAlpha = shownAlphaOf({ item, versionId: version.versionId, stack })
  const reason = blockedReason({ item, output, versionId: version.versionId })
  const isDisabled = !isNil(reason)
  const reasonId = useId()
  const tabIndexValue = isDisabled ? 0 : undefined
  const describedById = isDisabled ? reasonId : undefined

  const candidate = candidateOf(item, version.versionId)
  const dragPayload = dragPayloadOf(item, version.versionId)

  const drag = usePointerDrag({
    payload: dragPayload,
    ghostSrc: thumbSrcOf(item, version.versionId),
  })

  const canDrag = !isNil(dragPayload)
  const handlePointerDown = canDrag ? drag.onPointerDown : undefined

  const isSelected = useMediaPickerStore((state) => {
    return !isNil(state.outputUploads[outputKey(candidate)])
  })

  const handleSelect = (): void => {
    if (isNil(output)) {
      return
    }

    if (modeKind === 'toggle') {
      output.onToggle?.(candidate)

      return
    }

    output.onPick?.(candidate)
    closeMediaPicker()
  }

  const handlePreview = (): void => {
    previewGeneration({ item, versionId: version.versionId })
  }

  const hasPreview = isNonEmptyString(item.previewRef)
  const previewAction = hasPreview ? handlePreview : undefined

  return (
    <Tooltip content={reason}>
      <span tabIndex={tabIndexValue} aria-describedby={describedById} className="block">
        <div
          data-picker-tile
          onPointerDown={handlePointerDown}
          className={cn(
            PICKER_TILE_CLASSES,
            isDisabled && 'opacity-40',
            isSelected && SELECTED_TILE_CLASSES,
          )}
        >
          <MediaTilePreview
            kind={item.recordKind}
            thumbSrc={thumbSrcOf(item, version.versionId)}
            hasAlpha={hasAlpha}
          />

          <MediaTileControls
            label={`${item.modelTitle} generation`}
            selectLabel={`Use ${item.modelTitle} generation`}
            isBlocked={isDisabled}
            isSelected={isSelected}
            isMissing={false}
            descriptionId={describedById}
            onSelect={handleSelect}
            onPreview={previewAction}
          />

          <ReferenceVersionChip
            recordId={item.recordId}
            versionCount={item.versionCount}
            selectedVersionId={version.versionId}
            onSelect={version.setVersion}
          />

          {isDisabled && (
            <span id={reasonId} className="sr-only">
              {reason}
            </span>
          )}
        </div>
      </span>
    </Tooltip>
  )
}
