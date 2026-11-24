'use client'

import { isNil } from 'lodash-es'

import { PickerBody } from '@/features/media-picker/picker/PickerBody'

import { MaskActionBar } from './mask-action-bar'
import { dropRect } from './mask-area-geometry'
import { MaskDiscardDialog } from './mask-discard-dialog'
import { MaskEditFooter } from './mask-edit-footer'
import { MaskEditStage } from './mask-edit-stage'
import type { MaskEditorState } from './mask-editor-state'
import { useMaskEditorStore } from './mask-editor-store'
import { MaskRefsArea } from './mask-refs-area'
import { MaskSegmentDialog } from './mask-segment-dialog'
import { useMaskEditorPicker } from './use-mask-editor-picker'
import { useMaskEditorRefs } from './use-mask-editor-refs'
import type { MaskDropRefParams } from './use-stage-drop'

interface MaskEditBodyProps {
  editor: MaskEditorState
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
  const pickerRequest = useMaskEditorPicker({ refs, onUnassign: editor.onUnassignRef })

  const handleDropRef = (params: MaskDropRefParams): void => {
    const { item, fractionX, fractionY, areaId } = params
    const added = refs.add({ item })

    if (isNil(added)) {
      return
    }

    if (!isNil(areaId)) {
      editor.onAssignRef(areaId, added.id)

      return
    }

    const rect = dropRect({
      fx: fractionX,
      fy: fractionY,
      refWidth: item.width ?? 1,
      refHeight: item.height ?? 1,
      imageWidth: editor.width,
      imageHeight: editor.height,
    })

    editor.onCreateRect(rect, added.id)
  }

  const handleRemoveRef = (refId: string): void => {
    editor.onRemoveRef(refId)
    refs.remove(refId)
  }

  return (
    <div data-mask-editor className="flex size-full min-h-0 flex-col gap-2">
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
          <div className="min-h-0 flex-1">
            <MaskEditStage editor={editor} onDropRef={handleDropRef} />
          </div>

          <MaskRefsArea refs={refs.items} refUsage={editor.refUsage} onRemove={handleRemoveRef} />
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

      <MaskSegmentDialog editor={editor} />
      <MaskDiscardDialog
        isOpen={editor.isDiscardOpen}
        onOpenChange={editor.onKeepEditing}
        onKeepEditing={editor.onKeepEditing}
        onDiscard={editor.onDiscard}
      />
    </div>
  )
}
