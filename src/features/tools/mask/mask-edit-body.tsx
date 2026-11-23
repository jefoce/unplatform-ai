'use client'

import type { UploadItem } from '@/core/schemas/upload-item'
import { PickerBody } from '@/features/media-picker/picker/PickerBody'

import { MaskActionBar } from './mask-action-bar'
import { MaskEditStage } from './mask-edit-stage'
import type { MaskEditorState } from './mask-editor-state'
import { useMaskEditorStore } from './mask-editor-store'
import { MaskRefsArea } from './mask-refs-area'
import { MaskSegmentDialog } from './mask-segment-dialog'
import { useMaskEditorPicker } from './use-mask-editor-picker'
import { useMaskEditorRefs } from './use-mask-editor-refs'

interface MaskEditBodyProps {
  editor: MaskEditorState
}

/**
 * Areas 1 to 4 of the mask editor, one panel per job.
 */
export function MaskEditBody(props: MaskEditBodyProps) {
  const { editor } = props

  const request = useMaskEditorStore((state) => {
    return state.request
  })

  const activeOffset = editor.maskSlots.findIndex((slot) => {
    return slot.id === editor.activeMaskId
  })

  const activeRegionIndex = activeOffset < 0 ? 1 : activeOffset + 1
  const refs = useMaskEditorRefs({ request, slotCount: editor.maskSlots.length })
  const pickerRequest = useMaskEditorPicker({ refs, activeRegionIndex })

  const handleDropRef = (item: UploadItem, regionIndex: number): void => {
    refs.add({ item, regionIndex })
  }

  return (
    <div data-mask-editor className="flex size-full min-h-0 flex-col gap-2">
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <MaskEditStage
            editor={editor}
            activeRegionIndex={activeRegionIndex}
            onDropRef={handleDropRef}
          />
        </div>

        <div className="flex min-h-0 w-90 shrink-0 flex-col gap-2">
          <MaskRefsArea refs={refs} activeRegionIndex={activeRegionIndex} />

          <div
            data-mask-picker
            className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-surface-2"
          >
            <PickerBody variant="embedded" request={pickerRequest} />
          </div>
        </div>
      </div>

      <MaskActionBar editor={editor} />

      <MaskSegmentDialog editor={editor} />
    </div>
  )
}
