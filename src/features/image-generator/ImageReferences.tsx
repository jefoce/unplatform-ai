'use client'

import { DndContext } from '@dnd-kit/core'
import { SortableContext, type SortingStrategy } from '@dnd-kit/sortable'
import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { MaskReferenceCard } from '@/features/generator/references/MaskReferenceCard'
import { referenceCollisionDetection } from '@/features/generator/references/reference-collision'
import {
  type MaskEditorOpenRequest,
  type MaskEditorRef,
  requestMaskEditor,
} from '@/features/shared/mask-editor-request'
import { syncMaskRegionCount } from '@/features/shared/mask-regions-store'
import { maskFileUrl } from '@/lib/api/masks'
import { mediaUrl } from '@/lib/api/media-urls'

import { ImageMaskRefCount } from './ImageMaskRefCount'
import { ImageReferenceItem } from './ImageReferenceItem'
import { useImageGeneratorStore } from './store'
import { useImageReferencesDnd } from './use-image-references-dnd'

interface ImageReferencesProps {
  isUploadsLoading?: boolean
}

interface OpenMaskTargetParams {
  uploadId: string
  upload: UploadItem
  maskFiles: string[]
  refs: MaskEditorRef[]
}

function openMaskTarget(params: OpenMaskTargetParams): void {
  const { uploadId, upload, maskFiles, refs } = params

  const request: MaskEditorOpenRequest = {
    uploadId,
    src: mediaUrl(`uploads/${uploadId}`),
    size: { width: upload.width ?? 1, height: upload.height ?? 1 },
    maskRefs: maskFiles.map(maskFileUrl),
    refs,
  }

  requestMaskEditor(request)
}

/**
 * Chips keep their natural slots, no transform shifting during drag.
 */
const noSortStrategy: SortingStrategy = () => {
  return null
}

/**
 * Sortable image reference chips above the prompt, hidden when empty.
 */
export function ImageReferences(props: ImageReferencesProps) {
  const { isUploadsLoading } = props

  const references = useImageGeneratorStore((state) => {
    return state.references
  })

  const maskPrimaryImageId = useImageGeneratorStore((state) => {
    return state.maskPrimaryImageId
  })

  const uploadsById = useImageGeneratorStore((state) => {
    return state.uploadsById
  })

  const clearMask = useImageGeneratorStore((state) => {
    return state.clearMask
  })

  const dnd = useImageReferencesDnd()
  const isMaskMode = !isNil(maskPrimaryImageId)
  const maskModeAttr = isMaskMode ? 'true' : undefined

  let maskUpload: UploadItem | undefined

  if (!isNil(maskPrimaryImageId)) {
    maskUpload = uploadsById[maskPrimaryImageId]
  }

  if (!isMaskMode && references.length === 0) {
    return null
  }

  const handleOpenMask = (): void => {
    if (isNil(maskPrimaryImageId) || isNil(maskUpload)) {
      return
    }

    const maskFiles = useImageGeneratorStore.getState().maskFiles

    const refs = dnd.order.map((id, offset) => {
      return {
        id,
        label: `Image ${String(offset + 2)}`,
        src: mediaUrl(`uploads/${id}`),
      }
    })

    syncMaskRegionCount(maskFiles.length)

    openMaskTarget({ uploadId: maskPrimaryImageId, upload: maskUpload, maskFiles, refs })
  }

  return (
    <DndContext
      sensors={dnd.sensors}
      collisionDetection={referenceCollisionDetection}
      onDragStart={dnd.handleDragStart}
      onDragOver={dnd.handleDragOver}
      onDragEnd={dnd.handleDragEnd}
      onDragCancel={dnd.handleDragCancel}
    >
      <div
        className="flex h-16 items-center gap-2"
        data-image-references
        data-mask-mode={maskModeAttr}
      >
        {isMaskMode && (
          <MaskReferenceCard
            upload={maskUpload}
            isUploadsLoading={isUploadsLoading}
            onOpen={handleOpenMask}
            onRemove={clearMask}
          />
        )}

        {isMaskMode && <ImageMaskRefCount />}

        <SortableContext items={dnd.order} strategy={noSortStrategy}>
          {dnd.order.map((id) => {
            return (
              <ImageReferenceItem
                key={id}
                id={id}
                upload={uploadsById[id]}
                isUploadsLoading={isUploadsLoading}
                isMaskExtra={isMaskMode}
              />
            )
          })}
        </SortableContext>
      </div>
    </DndContext>
  )
}
