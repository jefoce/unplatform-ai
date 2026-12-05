'use client'

import { type ReactNode, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import type { MaskArea } from '@/core/mask/areas'
import { isMediaDragPayload } from '@/core/media/drag-payload'
import type { UploadItem } from '@/core/schemas/upload-item'
import { MaskLinkedRefs } from '@/features/generator/references/MaskLinkedRefs'
import { MaskReferenceCard } from '@/features/generator/references/MaskReferenceCard'
import {
  type MaskEditorOpenRequest,
  type MaskEditorRef,
  type MaskRefsBridge,
  requestMaskEditor,
} from '@/features/shared/mask-editor-request'
import { syncMaskRegionCount } from '@/features/shared/mask-regions-store'
import { ReferenceTileList } from '@/features/shared/references/ReferenceTileList'
import { maskFileUrl } from '@/lib/api/masks'
import { mediaUrl } from '@/lib/api/media-urls'
import { usePointerDropTarget } from '@/ui/use-pointer-drag'

import { dropImageReference } from './drop-image-reference'
import { ImageReferenceItem } from './ImageReferenceItem'
import { maskCardState } from './mask-card-state'
import { maskDocFiles, maskRefIdsOf } from './mask-doc'
import { currentImagePreset, imageMaskRefMax } from './preset'
import { useImageGeneratorStore } from './store'
import { useImageReferencesDnd } from './use-image-references-dnd'

interface ImageReferencesProps {
  isUploadsLoading?: boolean
}

interface OpenMaskTargetParams {
  uploadId: string
  upload: UploadItem
  maskFiles: string[]
  maskAreas: MaskArea[]
  refs: MaskEditorRef[]
}

interface OpenMaskFromBarParams {
  uploadId: string
  upload: UploadItem
  order: string[]
}

interface ReferenceTile {
  id: string
}

function maskRefsSubscribe(listener: () => void): () => void {
  return useImageGeneratorStore.subscribe(listener)
}

function maskRefIds(): string[] {
  return maskRefIdsOf(useImageGeneratorStore.getState().maskDoc)
}

function maskRefUploads(): UploadsById {
  return useImageGeneratorStore.getState().uploadsById
}

function addMaskRef(item: UploadItem): void {
  useImageGeneratorStore.getState().addMaskRefs([item])
}

function removeMaskRef(id: string): void {
  useImageGeneratorStore.getState().removeMaskRef(id)
}

function maskRefsBridge(): MaskRefsBridge {
  const preset = currentImagePreset(useImageGeneratorStore.getState().presetId)

  return {
    max: imageMaskRefMax(preset),
    subscribe: maskRefsSubscribe,
    getIds: maskRefIds,
    getUploads: maskRefUploads,
    add: addMaskRef,
    remove: removeMaskRef,
  }
}

function openMaskTarget(params: OpenMaskTargetParams): void {
  const { uploadId, upload, maskFiles, maskAreas, refs } = params

  const request: MaskEditorOpenRequest = {
    uploadId,
    src: mediaUrl(`uploads/${uploadId}`),
    size: { width: upload.width ?? 1, height: upload.height ?? 1 },
    maskRefs: maskFiles.map(maskFileUrl),
    maskAreas,
    refs,
    maskRefsBridge: maskRefsBridge(),
    presetId: useImageGeneratorStore.getState().presetId,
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
  const doc = useImageGeneratorStore.getState().maskDoc
  const maskFiles = maskDocFiles(doc)

  const maskAreas = (doc?.areas ?? []).filter((area) => {
    return !isNil(area.maskFile)
  })

  const uploadsById = useImageGeneratorStore.getState().uploadsById

  const refs = order.flatMap((id, offset) => {
    const item = uploadsById[id]

    if (isNil(item)) {
      return []
    }

    return [
      {
        id,
        label: `Image ${String(offset + 2)}`,
        src: mediaUrl(`uploads/${id}`),
        upload: item,
      },
    ]
  })

  syncMaskRegionCount(maskFiles.length)

  openMaskTarget({ uploadId, upload, maskFiles, maskAreas, refs })
}

interface RenderImageTileParams {
  tile: ReferenceTile
  isMaskMode: boolean
  isUploadsLoading?: boolean
  maskUpload?: UploadItem
  maskWarning: string | null
  linkedRefIds: string[]
  uploadsById: UploadsById
  onOpenMask: () => void
  onRemove: () => void
}

function renderImageTile(params: RenderImageTileParams): ReactNode {
  const { tile, isMaskMode, isUploadsLoading, maskUpload, maskWarning, linkedRefIds } = params
  const { uploadsById } = params

  if (isMaskMode && tile.id === 'primary') {
    return (
      <MaskReferenceCard
        key={tile.id}
        upload={maskUpload}
        isUploadsLoading={isUploadsLoading}
        warning={maskWarning}
        onOpen={params.onOpenMask}
        onRemove={params.onRemove}
      />
    )
  }

  if (isMaskMode && tile.id === 'linked') {
    return <MaskLinkedRefs key={tile.id} refIds={linkedRefIds} uploadsById={uploadsById} />
  }

  return (
    <ImageReferenceItem
      key={tile.id}
      id={tile.id}
      upload={uploadsById[tile.id]}
      isUploadsLoading={isUploadsLoading}
    />
  )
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

  const presetId = useImageGeneratorStore((state) => {
    return state.presetId
  })

  const maskDoc = useImageGeneratorStore((state) => {
    return state.maskDoc
  })

  const dnd = useImageReferencesDnd()

  const rowRef = useRef<HTMLDivElement>(null)

  usePointerDropTarget({
    ref: rowRef,
    accepts: isMediaDragPayload,
    onDrop: dropImageReference,
  })

  const isMaskMode = !isNil(maskPrimaryImageId)
  const maskModeAttr = isMaskMode ? 'true' : undefined
  const maskUpload = uploadOf(maskPrimaryImageId, uploadsById)

  const { linkedRefIds, maskWarning } = maskCardState({ maskDoc, presetId })

  if (!isMaskMode && references.length === 0) {
    return null
  }

  const handleOpenMask = (): void => {
    if (isNil(maskPrimaryImageId) || isNil(maskUpload)) {
      return
    }

    openMaskFromBar({
      uploadId: maskPrimaryImageId,
      upload: maskUpload,
      order: maskRefIdsOf(maskDoc),
    })
  }

  const maskTiles: ReferenceTile[] = [{ id: 'primary' }]

  if (linkedRefIds.length > 0) {
    maskTiles.push({ id: 'linked' })
  }

  const refTiles = dnd.order.map((id) => {
    return { id }
  })

  const handleRenderTile = (tile: ReferenceTile) => {
    return renderImageTile({
      tile,
      isMaskMode,
      isUploadsLoading,
      maskUpload,
      maskWarning,
      linkedRefIds,
      uploadsById,
      onOpenMask: handleOpenMask,
      onRemove: clearMask,
    })
  }

  let items = refTiles

  if (isMaskMode) {
    items = [...maskTiles, ...refTiles]
  }

  const reorder = isMaskMode ? undefined : dnd

  return (
    <ReferenceTileList
      layout="row"
      items={items}
      renderTile={handleRenderTile}
      dataAttrs={{ 'data-image-references': '', 'data-mask-mode': maskModeAttr }}
      reorder={reorder}
      containerRef={rowRef}
    />
  )
}
