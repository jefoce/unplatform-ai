'use client'

import { useId } from 'react'
import { isNil } from 'lodash-es'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { GridItem } from '@/core/feed/grid-item'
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
import { thumbUrl } from '@/lib/api/media-urls'
import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'
import { usePointerDrag } from '@/ui/use-pointer-drag'

import type { PickerOutputMode } from './store'
import { useGenerationTile } from './use-generation-tile'

interface GenerationTileProps {
  item: GridItem
  modeKind: 'pick' | 'toggle'
  output?: PickerOutputMode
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

/**
 * One generation tile in the picker, image output or video record.
 */
export function GenerationTile(props: GenerationTileProps) {
  const { item, modeKind, output } = props

  const { versionId, setVersion, isSelected, reason, onSelect, onPreview } = useGenerationTile({
    item,
    modeKind,
    output,
  })

  const stack = useRecordVersions(item.recordId, !isNil(versionId))
  const hasAlpha = shownAlphaOf({ item, versionId, stack })
  const isDisabled = !isNil(reason)
  const reasonId = useId()
  const tabIndexValue = isDisabled ? 0 : undefined
  const describedById = isDisabled ? reasonId : undefined

  const dragPayload = dragPayloadOf(item, versionId)

  const drag = usePointerDrag({
    payload: dragPayload,
    ghostSrc: thumbSrcOf(item, versionId),
  })

  const canDrag = !isNil(dragPayload)
  const handlePointerDown = canDrag ? drag.onPointerDown : undefined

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
            thumbSrc={thumbSrcOf(item, versionId)}
            hasAlpha={hasAlpha}
          />

          <MediaTileControls
            label={`${item.modelTitle} generation`}
            selectLabel={`Use ${item.modelTitle} generation`}
            isBlocked={isDisabled}
            isSelected={isSelected}
            isMissing={false}
            descriptionId={describedById}
            onSelect={onSelect}
            onPreview={onPreview}
          />

          <ReferenceVersionChip
            recordId={item.recordId}
            versionCount={item.versionCount}
            selectedVersionId={versionId}
            onSelect={setVersion}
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
