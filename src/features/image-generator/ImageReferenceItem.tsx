'use client'

import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { referenceUploads } from '@/features/generator/references/reference-notes'
import { SortableReference } from '@/features/generator/references/SortableReference'
import { type ActionKey, openPreview } from '@/features/preview/preview-store'
import { openUploadVersion } from '@/features/shared/open-record-at-version'

import { openImageReplacePicker, replaceImageReference } from './image-picker'
import { maskRefIdsOf } from './mask-doc'
import { useImageGeneratorStore } from './store'

function availablePreviewActions(): ActionKey[] {
  return ['remove', 'replace']
}

function noPreviewActions(): ActionKey[] {
  return []
}

// The preview can move to another reference, so the shown item is the target.
function handleReplaceAction(item: UploadItem): void {
  openImageReplacePicker(item.id)
}

interface ImageReferenceItemProps {
  id: string
  upload?: UploadItem
  isUploadsLoading?: boolean
  isMaskExtra?: boolean
}

/**
 * One sortable image reference with preview, replace and remove.
 */
export function ImageReferenceItem(props: ImageReferenceItemProps) {
  const { id, upload, isUploadsLoading, isMaskExtra = false } = props

  const storedReferences = useImageGeneratorStore((state) => {
    return state.references
  })

  const maskDoc = useImageGeneratorStore((state) => {
    return state.maskDoc
  })

  let references = storedReferences

  if (isMaskExtra) {
    references = maskRefIdsOf(maskDoc)
  }

  const uploadsById = useImageGeneratorStore((state) => {
    return state.uploadsById
  })

  const removeReference = useImageGeneratorStore((state) => {
    const remove = isMaskExtra ? state.removeMaskRef : state.removeReference

    return remove
  })

  const handleVersionReplace = (next: UploadItem): void => {
    replaceImageReference(id, next)
  }

  const handleRemove = (): void => {
    removeReference(id)
  }

  const handleRemoveAction = (item: UploadItem): boolean => {
    removeReference(item.id)

    return true
  }

  const handleRelink = (): void => {
    openImageReplacePicker(id)
  }

  const available = isMaskExtra ? noPreviewActions : availablePreviewActions
  const removeHint = isMaskExtra ? 'Remove in Mask' : undefined
  const versionReplace = isMaskExtra ? undefined : handleVersionReplace

  const handlePreview = (): void => {
    if (!isNil(upload) && openUploadVersion(upload)) {
      return
    }

    const items = referenceUploads(references, uploadsById)

    const index = items.findIndex((item) => {
      return item.id === id
    })

    openPreview({
      items,
      index,
      allowUse: false,
      actions: {
        remove: handleRemoveAction,
        replace: handleReplaceAction,
        available,
      },
    })
  }

  return (
    <SortableReference
      id={id}
      upload={upload}
      className="size-16 shrink-0"
      isUploadsLoading={isUploadsLoading}
      isRemoveDisabled={isMaskExtra}
      removeHint={removeHint}
      onOpenPreview={handlePreview}
      onRelink={handleRelink}
      onRemove={handleRemove}
      onVersionReplace={versionReplace}
    />
  )
}
