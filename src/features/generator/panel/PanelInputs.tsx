'use client'

import { getPreset } from '@/core/presets'
import { takesEditImages } from '@/core/video-edit/edit-preset'

import { EditClipSlot } from '../edit/EditClipSlot'
import { AudioTrackSlot } from '../frames/AudioTrackSlot'
import { FrameSlots } from '../frames/FrameSlots'
import { ReferencesBox } from '../references/ReferencesBox'
import { useGeneratorStore } from '../store/store'

interface PanelInputsProps {
  isUploadsLoading: boolean

  /**
   * Why the clip of an edit cannot be sent, shown under the slot.
   */
  clipError: string | null
}

/**
 * Media inputs of the mode on show: the frames, the references, or the clip to edit.
 */
export function PanelInputs(props: PanelInputsProps) {
  const { isUploadsLoading, clipError } = props

  const tab = useGeneratorStore((state) => {
    return state.tab
  })

  const preset = getPreset(
    useGeneratorStore((state) => {
      return state.presetId
    }),
  )

  const isFrames = tab === 'frames'
  const isEdit = tab === 'edit'
  const hasReferences = !isFrames && (!isEdit || takesEditImages(preset))

  return (
    <>
      {isFrames && preset.frames.start && (
        <div data-frame-area className="mb-4">
          <div className="h-36">
            <FrameSlots />
          </div>
        </div>
      )}
      <AudioTrackSlot />
      {isEdit && <EditClipSlot error={clipError} />}
      {hasReferences && (
        <div className="mb-4">
          <ReferencesBox isUploadsLoading={isUploadsLoading} />
        </div>
      )}
    </>
  )
}
