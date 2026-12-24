'use client'

import { isEmpty, isNil } from 'lodash-es'

import type { KindExtensions } from '@/core/media/media-kinds'
import type { MediaKind } from '@/core/media/media-types'
import { type RefSlot, slotLabel } from '@/core/prompt-tokens'
import type { UploadItem } from '@/core/schemas/upload-item'
import { pickerAnchor } from '@/features/media-picker/picker/anchors'
import { openMediaPicker } from '@/features/media-picker/picker/store'
import { openPreview, type PreviewActions } from '@/features/preview/preview-store'
import { openUploadVersion } from '@/features/shared/open-record-at-version'

import { ReferenceThumb } from './ReferenceThumb'
import { SortableReference } from './SortableReference'

interface ReferencePreviewOptions {
  previewUploads: UploadItem[]
  slots: Map<string, RefSlot>
}

interface ReferenceReplaceOptions {
  extensions?: KindExtensions
  relinkKinds?: MediaKind[]
}

interface ReferenceItemProps {
  id: string
  upload?: UploadItem
  label?: string
  note?: string
  isLifted?: boolean
  isUploadsLoading?: boolean
  preview: ReferencePreviewOptions
  replace?: ReferenceReplaceOptions
  onSelectSlot: (slot: RefSlot) => void
  onReplace: (id: string, upload: UploadItem) => boolean
  onRemove: (id: string) => void
}

/**
 * Slot label for a reference id, or null when the id has no slot.
 */
function referenceLabel(slots: Map<string, RefSlot>, item: UploadItem): string | null {
  const slot = slots.get(item.id)

  if (!slot) {
    return null
  }

  return slotLabel(slot)
}

interface ReferencePreviewParams {
  id: string
  upload?: UploadItem
  previewUploads: UploadItem[]
  actions: PreviewActions
}

/**
 * Opens the referenced record at its version, else the upload preview.
 */
function openReferencePreview(params: ReferencePreviewParams): void {
  const { id, upload, previewUploads, actions } = params

  if (!isNil(upload) && openUploadVersion(upload)) {
    return
  }

  const index = previewUploads.findIndex((item) => {
    return item.id === id
  })

  openPreview({ items: previewUploads, index, allowUse: false, actions })
}

interface ReplaceReferenceParams {
  mode: 'replace' | 'relink'
  id: string
  kinds: MediaKind[]
  extensions?: KindExtensions
  onReplace: (id: string, upload: UploadItem) => boolean
}

function replaceReferenceWith(params: ReplaceReferenceParams): void {
  const { mode, id, kinds, extensions, onReplace } = params

  const handlePick = (upload: UploadItem): boolean => {
    return onReplace(id, upload)
  }

  openMediaPicker({
    openerKey: `references:${mode}:${id}`,
    kinds,
    extensions,
    anchor: pickerAnchor('references'),
    mode: { kind: 'pick', onPick: handlePick },
  })
}

function relinkKindsOf(props: ReferenceItemProps): MediaKind[] {
  const kinds = props.replace?.relinkKinds

  if (!isNil(kinds)) {
    return kinds
  }

  if (isNil(props.upload)) {
    return []
  }

  return [props.upload.kind]
}

interface ReferenceHandlers {
  handleOpenPreview?: () => void
  handleRelink: () => void
  handleRemove: () => void
  handleVersionReplace: (upload: UploadItem) => void
}

function previewHandlerOf(upload: UploadItem | undefined, onPreview: () => void) {
  if (isNil(upload)) {
    return
  }

  return onPreview
}

function referenceHandlersOf(props: ReferenceItemProps): ReferenceHandlers {
  const { id, upload, preview, replace } = props
  const { previewUploads, slots } = preview
  const extensions = replace?.extensions

  const handleInsert = (item: UploadItem): void => {
    const slot = slots.get(item.id)

    if (slot) {
      props.onSelectSlot(slot)
    }
  }

  const handleReplace = (item: UploadItem): void => {
    replaceReferenceWith({
      mode: 'replace',
      id: item.id,
      kinds: [item.kind],
      extensions,
      onReplace: props.onReplace,
    })
  }

  const handleRelink = (): void => {
    const kinds = relinkKindsOf(props)

    if (isEmpty(kinds)) {
      return
    }

    replaceReferenceWith({
      mode: 'relink',
      id,
      kinds,
      extensions,
      onReplace: props.onReplace,
    })
  }

  const handleRemoveAction = (item: UploadItem): void => {
    props.onRemove(item.id)
  }

  const handleLabel = (item: UploadItem): string | null => {
    return referenceLabel(slots, item)
  }

  const handleRemove = (): void => {
    props.onRemove(id)
  }

  const handleVersionReplace = (next: UploadItem): void => {
    props.onReplace(id, next)
  }

  const handlePreview = (): void => {
    openReferencePreview({
      id,
      upload,
      previewUploads,
      actions: {
        insert: handleInsert,
        replace: handleReplace,
        remove: handleRemoveAction,
        label: handleLabel,
      },
    })
  }

  return {
    handleOpenPreview: previewHandlerOf(upload, handlePreview),
    handleRelink,
    handleRemove,
    handleVersionReplace,
  }
}

/**
 * One reference cell with preview, replace and remove handlers.
 */
export function ReferenceItem(props: ReferenceItemProps) {
  const { id, upload, label, note, isLifted, isUploadsLoading } = props

  const { handleOpenPreview, handleRelink, handleRemove, handleVersionReplace } =
    referenceHandlersOf(props)

  if (isLifted === true) {
    return (
      <ReferenceThumb
        upload={upload}
        label={label}
        note={note}
        isUploadsLoading={isUploadsLoading}
        onOpenPreview={handleOpenPreview}
        onRelink={handleRelink}
        onRemove={handleRemove}
        onVersionReplace={handleVersionReplace}
        lifted
      />
    )
  }

  return (
    <SortableReference
      id={id}
      upload={upload}
      label={label}
      note={note}
      isUploadsLoading={isUploadsLoading}
      onOpenPreview={handleOpenPreview}
      onRelink={handleRelink}
      onRemove={handleRemove}
      onVersionReplace={handleVersionReplace}
    />
  )
}
