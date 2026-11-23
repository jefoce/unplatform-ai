'use client'

import { DndContext } from '@dnd-kit/core'
import { SortableContext, type SortingStrategy } from '@dnd-kit/sortable'
import { isNil, uniq } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import type { UploadItem } from '@/core/schemas/upload-item'
import { MaskLinkedRefs } from '@/features/generator/references/MaskLinkedRefs'
import { MaskReferenceCard } from '@/features/generator/references/MaskReferenceCard'
import { referenceCollisionDetection } from '@/features/generator/references/reference-collision'
import {
  type MaskEditorOpenRequest,
  type MaskEditorRef,
  requestMaskEditor,
} from '@/features/shared/mask-editor-request'
import { syncMaskRegionCount, useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { maskFileUrl } from '@/lib/api/masks'
import { mediaUrl } from '@/lib/api/media-urls'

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

interface OpenMaskFromBarParams {
  uploadId: string
  upload: UploadItem
  order: string[]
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

function uploadOf(id: string | null, uploadsById: UploadsById): UploadItem | undefined {
  if (isNil(id)) {
    return undefined
  }

  return uploadsById[id]
}

function openMaskFromBar(params: OpenMaskFromBarParams): void {
  const { uploadId, upload, order } = params
  const maskFiles = useImageGeneratorStore.getState().maskFiles

  const refs = order.map((id, offset) => {
    return {
      id,
      label: `Image ${String(offset + 2)}`,
      src: mediaUrl(`uploads/${id}`),
    }
  })

  syncMaskRegionCount(maskFiles.length)

  openMaskTarget({ uploadId, upload, maskFiles, refs })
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

  const regions = useMaskRegionsStore((state) => {
    return state.regions
  })

  const dnd = useImageReferencesDnd()
  const isMaskMode = !isNil(maskPrimaryImageId)
  const maskModeAttr = isMaskMode ? 'true' : undefined
  const maskUpload = uploadOf(maskPrimaryImageId, uploadsById)

  const linkedRefIds = uniq(
    regions.flatMap((region) => {
      return region.refIds
    }),
  )

  if (!isMaskMode && references.length === 0) {
    return null
  }

  const handleOpenMask = (): void => {
    if (isNil(maskPrimaryImageId) || isNil(maskUpload)) {
      return
    }

    openMaskFromBar({ uploadId: maskPrimaryImageId, upload: maskUpload, order: dnd.order })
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

        {isMaskMode && <MaskLinkedRefs refIds={linkedRefIds} uploadsById={uploadsById} />}

        {!isMaskMode && (
          <SortableContext items={dnd.order} strategy={noSortStrategy}>
            {dnd.order.map((id) => {
              return (
                <ImageReferenceItem
                  key={id}
                  id={id}
                  upload={uploadsById[id]}
                  isUploadsLoading={isUploadsLoading}
                />
              )
            })}
          </SortableContext>
        )}
      </div>
    </DndContext>
  )
}
