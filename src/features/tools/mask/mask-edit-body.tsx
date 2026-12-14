'use client'

import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'
import type { UploadItem } from '@/core/schemas/upload-item'
import { PickerBody } from '@/features/media-picker/picker/PickerBody'
import { ToolDownloadSection } from '@/features/tools/tool-download-section'

import { MaskActionBar } from './mask-action-bar'
import { dropRect } from './mask-area-geometry'
import { deleteMaskLayer } from './mask-delete-layer'
import { MaskEditFooter } from './mask-edit-footer'
import { MaskEditStage } from './mask-edit-stage'
import type { MaskEditorState } from './mask-editor-state'
import { useMaskEditorStore } from './mask-editor-store'
import { MaskLayersList } from './mask-layers-list'
import { MaskModelHeader } from './mask-model-header'
import { useMaskEditorPicker } from './use-mask-editor-picker'
import { type MaskEditorRefs, useMaskEditorRefs } from './use-mask-editor-refs'
import type { MaskDropRefParams } from './use-stage-drop'

interface MaskEditBodyProps {
  editor: MaskEditorState
}

interface RefRectParams {
  item: UploadItem
  editor: MaskEditorState
  fx: number
  fy: number
}

function refRect(params: RefRectParams): MaskAreaRect {
  const { item, editor, fx, fy } = params

  return dropRect({
    fx,
    fy,
    refWidth: item.width ?? 1,
    refHeight: item.height ?? 1,
    imageWidth: editor.width,
    imageHeight: editor.height,
  })
}

interface AddRefParams {
  editor: MaskEditorState
  refs: MaskEditorRefs
  item: UploadItem
}

/**
 * Adds a reference and gives it a new centered layer.
 */
function addRefWithArea(params: AddRefParams): void {
  const { editor, refs, item } = params
  const added = refs.add({ item })

  if (isNil(added)) {
    return
  }

  editor.onCreateRect(refRect({ item, editor, fx: 0.5, fy: 0.5 }), added.id)
}

interface DropRefParams {
  editor: MaskEditorState
  refs: MaskEditorRefs
  drop: MaskDropRefParams
}

/**
 * Drops a reference onto an area or onto the image as a new layer.
 */
function dropRefOnImage(params: DropRefParams): void {
  const { editor, refs, drop } = params
  const { item, fractionX, fractionY, areaId } = drop
  const added = refs.add({ item })

  if (isNil(added)) {
    return
  }

  if (!isNil(areaId)) {
    editor.onAssignRef(areaId, added.id)

    return
  }

  editor.onCreateRect(refRect({ item, editor, fx: fractionX, fy: fractionY }), added.id)
}

interface DeleteLayerParams {
  editor: MaskEditorState
  refs: MaskEditorRefs
  id: string
}

/**
 * Asks first, then deletes a layer and drops a reference it alone used.
 */
function deleteLayerWithRef(params: DeleteLayerParams): void {
  const { editor, refs, id } = params

  void deleteMaskLayer({
    areas: editor.areas,
    refUsage: editor.refUsage,
    refs,
    id,
    onDeleteArea: editor.onDeleteArea,
  })
}

interface DropRefOnAreaParams {
  editor: MaskEditorState
  refs: MaskEditorRefs
  areaId: string
  item: UploadItem
}

/**
 * Adds a dropped upload as a ref and links it to the area under the pointer.
 */
function dropRefOnArea(params: DropRefOnAreaParams): void {
  const { editor, refs, areaId, item } = params
  const added = refs.add({ item })

  if (isNil(added)) {
    return
  }

  editor.onAssignRef(areaId, added.id)
}

interface RemoveLayerReferenceParams {
  editor: MaskEditorState
  refs: MaskEditorRefs
  refId: string
}

/**
 * Drops a layer's reference but keeps its mask.
 */
function removeLayerReference(params: RemoveLayerReferenceParams): void {
  const { editor, refs, refId } = params

  refs.remove(refId)
  editor.onRemoveReference(refId)
}

/**
 * Stage, refs list, picker, toolbar and footer of the mask editor.
 */
export function MaskEditBody(props: MaskEditBodyProps) {
  const { editor } = props

  const request = useMaskEditorStore((state) => {
    return state.request
  })

  const refs = useMaskEditorRefs({ request })

  const handleAddRef = (item: UploadItem): void => {
    addRefWithArea({ editor, refs, item })
  }

  const pickerRequest = useMaskEditorPicker({
    refs,
    onAdd: handleAddRef,
    onUnassign: editor.onUnassignRef,
  })

  const switchState = refs.modelSwitch

  const modelHeader = !isNil(switchState) && (
    <MaskModelHeader switchState={switchState} onSwitch={refs.switchModel} />
  )

  const handleDropRef = (drop: MaskDropRefParams): void => {
    dropRefOnImage({ editor, refs, drop })
  }

  const handleDropUpload = (areaId: string, item: UploadItem): void => {
    dropRefOnArea({ editor, refs, areaId, item })
  }

  const handleReplaceRef = (refId: string, item: UploadItem): void => {
    const next = refs.replace(refId, item)

    if (isNil(next)) {
      return
    }

    editor.onReplaceRef({ refId, nextRefId: next.id, versionId: item.refVersionId ?? null })
  }

  const handleRemoveReference = (refId: string): void => {
    removeLayerReference({ editor, refs, refId })
  }

  const handleDeleteLayer = (id: string): void => {
    deleteLayerWithRef({ editor, refs, id })
  }

  return (
    <div data-mask-editor className="flex size-full min-h-0 flex-col gap-2">
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
          <div className="min-h-0 flex-1">
            <MaskEditStage editor={editor} onDropRef={handleDropRef} onDelete={handleDeleteLayer} />
          </div>

          <MaskActionBar editor={editor} />
        </div>

        <div className="flex min-h-0 w-90 shrink-0 flex-col gap-2">
          <div
            data-mask-picker
            className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-control border border-line bg-surface-2"
          >
            <PickerBody variant="embedded" request={pickerRequest} header={modelHeader} />
          </div>

          <MaskLayersList
            areas={editor.areas}
            activeId={editor.activeAreaId}
            width={editor.width}
            height={editor.height}
            onAdd={editor.onCreateBrush}
            onSelect={editor.onSelectArea}
            onDelete={handleDeleteLayer}
            onDropUpload={handleDropUpload}
            onRemoveReference={handleRemoveReference}
            onReplaceVersion={handleReplaceRef}
          />

          {!editor.hasContent && (
            <p data-mask-hint className="px-1 text-xs text-fg-3">
              Need at least one mask
            </p>
          )}
        </div>
      </div>

      <MaskEditFooter editor={editor} />

      <ToolDownloadSection title="Download segmentation model?" download={editor.segmentDownload} />
    </div>
  )
}
