'use client'

import type { SortingStrategy } from '@dnd-kit/sortable'
import { isNil, uniq } from 'lodash-es'
import type { ReactNode } from 'react'

import type { UploadsById } from '@/core/api/uploads'
import type { MaskDoc } from '@/core/mask/areas'
import type { UploadItem } from '@/core/schemas/upload-item'
import { MaskLinkedRefs } from '@/features/generator/references/MaskLinkedRefs'
import { MaskReferenceCard } from '@/features/generator/references/MaskReferenceCard'
import { referenceCollisionDetection } from '@/features/generator/references/reference-collision'
import {
  type MaskEditorOpenRequest,
  type MaskEditorRef,
  type MaskRefsBridge,
  requestMaskEditor,
} from '@/features/shared/mask-editor-request'
import { syncMaskRegionCount } from '@/features/shared/mask-regions-store'
import {
  ReferenceTileList,
  type SortableConfig,
} from '@/features/shared/references/ReferenceTileList'
import { maskFileUrl } from '@/lib/api/masks'
import { mediaUrl } from '@/lib/api/media-urls'

import { ImageReferenceItem } from './ImageReferenceItem'
import { maskDocFiles, maskRefIdsOf } from './mask-doc'
import { currentImagePreset, imageMaskRefMax, maskCardWarning } from './preset'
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
  const { uploadId, upload, maskFiles, refs } = params

  const request: MaskEditorOpenRequest = {
    uploadId,
    src: mediaUrl(`uploads/${uploadId}`),
    size: { width: upload.width ?? 1, height: upload.height ?? 1 },
    maskRefs: maskFiles.map(maskFileUrl),
    refs,
    maskRefsBridge: maskRefsBridge(),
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
  const maskFiles = maskDocFiles(useImageGeneratorStore.getState().maskDoc)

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

  openMaskTarget({ uploadId, upload, maskFiles, refs })
}

/**
 * Chips keep their natural slots, no transform shifting during drag.
 */
const noSortStrategy: SortingStrategy = () => {
  return null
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

  if (isMaskMode) {
    if (tile.id === 'primary') {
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

interface MaskCardStateParams {
  maskDoc: MaskDoc | null
  presetId: string
}

interface MaskCardState {
  linkedRefIds: string[]
  maskWarning: string | null
}

function maskCardState(params: MaskCardStateParams): MaskCardState {
  const { maskDoc, presetId } = params

  let areaCount = 0

  if (!isNil(maskDoc)) {
    areaCount = maskDoc.areas.length
  }

  return {
    linkedRefIds: uniq(maskRefIdsOf(maskDoc)),
    maskWarning: maskCardWarning(currentImagePreset(presetId), areaCount),
  }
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

    openMaskFromBar({ uploadId: maskPrimaryImageId, upload: maskUpload, order: dnd.order })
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

  const items = isMaskMode ? maskTiles : refTiles

  let sortableConfig: SortableConfig | undefined

  if (!isMaskMode) {
    sortableConfig = {
      order: dnd.order,
      sensors: dnd.sensors,
      collisionDetection: referenceCollisionDetection,
      strategy: noSortStrategy,
      onDragStart: dnd.handleDragStart,
      onDragOver: dnd.handleDragOver,
      onDragEnd: dnd.handleDragEnd,
      onDragCancel: dnd.handleDragCancel,
    }
  }

  return (
    <ReferenceTileList
      layout="row"
      items={items}
      renderTile={handleRenderTile}
      dataAttrs={{ 'data-image-references': '', 'data-mask-mode': maskModeAttr }}
      sortable={sortableConfig}
    />
  )
}
