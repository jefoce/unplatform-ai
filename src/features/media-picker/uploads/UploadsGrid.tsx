'use client'

import { useState } from 'react'
import { isEmpty } from 'lodash-es'

import type { KindExtensions } from '@/core/media/media-kinds'
import type { MediaKind } from '@/core/media/media-types'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { PreviewActions } from '@/features/preview/preview-store'

import { ChooseDiskTile } from '../folders/ChooseDiskTile'
import { MediaRow } from '../tiles/MediaRow'
import { PICKER_GRID_CLASSES, PICKER_GRID_STYLE } from '../tiles/tile-classes'
import { UploadingRow } from './UploadingRow'
import type { UploadProgressItem } from './UploadProgressTile'
import { UploadTile } from './UploadTile'

interface UploadsGridProps {
  items: UploadItem[]
  uploading: UploadProgressItem[]
  isLoading: boolean
  canChooseFiles: boolean
  kinds: MediaKind[]
  max: number
  extensions?: KindExtensions
  actions: PreviewActions
  selectionNumbers?: Map<string, number>
  isSelected: (item: UploadItem) => boolean
  disabledReason: (item: UploadItem) => string | undefined
  onUploaded: (items: UploadItem[]) => void
  onRetry?: (id: string) => void
  onDismiss?: (id: string) => void
  onSelect: (item: UploadItem) => void
  onDelete: (item: UploadItem) => void
}

const SKELETON = [0, 1, 2, 3]

/** Uploads grid with the upload tile first. */
export function UploadsGrid(props: UploadsGridProps) {
  const { items, uploading, isLoading, canChooseFiles, kinds, max, extensions, actions } = props
  const [isUploadingTile, setIsUploadingTile] = useState(false)
  const isEmptyList = isEmpty(items)
  const isInitialLoading = isLoading && isEmptyList

  return (
    <div className="min-h-0 flex-1 scrollbar-gutter-stable overflow-y-auto overscroll-contain">
      <div className={PICKER_GRID_CLASSES} style={PICKER_GRID_STYLE}>
        {uploading.map((entry) => {
          return (
            <UploadingRow
              key={entry.id}
              entry={entry}
              onRetry={props.onRetry}
              onDismiss={props.onDismiss}
            />
          )
        })}
        {canChooseFiles && (
          <ChooseDiskTile
            kinds={kinds}
            max={max}
            extensions={extensions}
            onUploaded={props.onUploaded}
          />
        )}
        {!canChooseFiles && (
          <UploadTile
            kinds={kinds}
            max={max}
            extensions={extensions}
            onUploaded={props.onUploaded}
            onUploadingChange={setIsUploadingTile}
          />
        )}
        {items.map((item, previewIndex) => {
          return (
            <MediaRow
              key={item.id}
              item={item}
              items={items}
              previewIndex={previewIndex}
              actions={actions}
              selectionNumber={props.selectionNumbers?.get(item.id)}
              isSelected={props.isSelected(item)}
              disabledReason={props.disabledReason(item)}
              onSelect={props.onSelect}
              onDelete={props.onDelete}
            />
          )
        })}
        {isInitialLoading &&
          SKELETON.map((key) => {
            return (
              <div key={key} className="aspect-square animate-pulse rounded-control bg-surface-2" />
            )
          })}
        {!isLoading && isEmptyList && isEmpty(uploading) && !isUploadingTile && (
          <p className="col-span-full py-8 text-center text-sm text-fg-2">No uploads yet</p>
        )}
      </div>
    </div>
  )
}
