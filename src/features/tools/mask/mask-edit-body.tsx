'use client'

import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'
import type { UploadItem } from '@/core/schemas/upload-item'
import { PickerBody } from '@/features/media-picker/picker/PickerBody'
import { ToolDownloadSection } from '@/features/tools/tool-download-section'

import { MaskActionBar } from './mask-action-bar'
import { dropRect } from './mask-area-geometry'
import { refAreaNumbersOf } from './mask-area-model'
import { MaskDiscardDialog } from './mask-discard-dialog'
import { MaskDragTrace } from './mask-drag-trace'
import { MaskEditFooter } from './mask-edit-footer'
import { MaskEditStage } from './mask-edit-stage'
import type { MaskEditorState } from './mask-editor-state'
import { useMaskEditorStore } from './mask-editor-store'
import { MaskRefsArea } from './mask-refs-area'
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
 * Adds a reference and gives it a centered area when it has none.
 */
function addRefWithArea(params: AddRefParams): void {
  const { editor, refs, item } = params
  const added = refs.add({ item })

  if (isNil(added)) {
    return
  }

  const hasArea = editor.areas.some((area) => {
    return area.refId === added.id
  })

  if (hasArea) {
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
 * Drops a reference onto the image, moving its area or linking the target area.
 */
function dropRefOnImage(params: DropRefParams): void {
  const { editor, refs, drop } = params
  const { item, fractionX, fractionY, areaId } = drop
  const added = refs.add({ item })

  if (isNil(added)) {
    return
  }

  const linked = editor.areas.find((area) => {
    return area.refId === added.id
  })

  if (!isNil(linked)) {
    editor.onUpdateRect(linked.id, refRect({ item, editor, fx: fractionX, fy: fractionY }))

    return
  }

  if (!isNil(areaId)) {
    editor.onAssignRef(areaId, added.id)

    return
  }

  editor.onCreateRect(refRect({ item, editor, fx: fractionX, fy: fractionY }), added.id)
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

  const handleDropRef = (drop: MaskDropRefParams): void => {
    dropRefOnImage({ editor, refs, drop })
  }

  const handleRemoveRef = (refId: string): void => {
    editor.onRemoveRef(refId)
    refs.remove(refId)
  }

  const handleReplaceRef = (refId: string, item: UploadItem): void => {
    const next = refs.replace(refId, item)

    if (isNil(next)) {
      return
    }

    editor.onReplaceRef({ refId, nextRefId: next.id, versionId: item.refVersionId ?? null })
  }

  const areaNumbers = refAreaNumbersOf(editor.areas)

  return (
    <div data-mask-editor className="flex size-full min-h-0 flex-col gap-2">
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
          <div className="min-h-0 flex-1">
            <MaskEditStage editor={editor} onDropRef={handleDropRef} />
          </div>

          {refs.hasBridge && (
            <MaskRefsArea
              refs={refs.items}
              refUsage={editor.refUsage}
              areaNumbers={areaNumbers}
              onAddRef={handleAddRef}
              onRemove={handleRemoveRef}
              onReplaceVersion={handleReplaceRef}
            />
          )}
        </div>

        <div
          data-mask-picker
          className="flex min-h-0 w-90 shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-surface-2"
        >
          <PickerBody variant="embedded" request={pickerRequest} />
        </div>
      </div>

      <MaskActionBar editor={editor} />
      <MaskEditFooter editor={editor} />

      <ToolDownloadSection title="Download segmentation model?" download={editor.segmentDownload} />
      <MaskDiscardDialog
        isOpen={editor.isDiscardOpen}
        onOpenChange={editor.onKeepEditing}
        onKeepEditing={editor.onKeepEditing}
        onDiscard={editor.onDiscard}
      />
      <MaskDragTrace />
    </div>
  )
}
