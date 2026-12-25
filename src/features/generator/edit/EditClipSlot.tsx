'use client'

import { type MouseEvent, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { pickerAnchor, registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import { runOutputOnce } from '@/features/media-picker/picker/picker-run'
import { openMediaPicker, type PickerOutputCandidate } from '@/features/media-picker/picker/store'
import { openPreview } from '@/features/preview/preview-store'
import { openUploadVersion } from '@/features/shared/open-record-at-version'
import { ReferenceDropTarget } from '@/features/shared/references/ReferenceDropTarget'

import { FrameSlotCard } from '../frames/FrameSlotCard'
import { applyUploadClip, linkPickerOutput } from '../media-actions'
import { dropReference } from '../references/drop-reference'
import { useGeneratorStore } from '../store/store'
import { EditClipNote } from './EditClipNote'
import { useEditClip } from './use-edit-clip'

interface EditClipSlotProps {
  error: string | null
}

function pickClip(upload: UploadItem): void {
  useGeneratorStore.getState().setEditSource(upload)
}

function pickOutput(candidate: PickerOutputCandidate): Promise<boolean> {
  return runOutputOnce(candidate, async (isCurrent) => {
    const upload = await linkPickerOutput(candidate)

    if (isNil(upload) || upload.kind !== 'video' || !isCurrent()) {
      return false
    }

    return applyUploadClip(upload) === 'added'
  })
}

function openClipPicker(): void {
  openMediaPicker({
    openerKey: 'edit:clip',
    kinds: ['video'],
    anchor: pickerAnchor('frames'),
    generations: 'video',
    mode: { kind: 'pick', onPick: pickClip },
    output: { onPick: pickOutput },
  })
}

function removeClip(): void {
  useGeneratorStore.getState().setEditSource(null)
}

function handleRemove(event: MouseEvent<HTMLButtonElement>): void {
  event.stopPropagation()
  removeClip()
}

function previewClip(upload: UploadItem): void {
  if (openUploadVersion(upload)) {
    return
  }

  openPreview({
    items: [upload],
    index: 0,
    allowUse: false,
    actions: { replace: openClipPicker, remove: removeClip },
  })
}

/**
 * The one video an edit changes, from an upload, History, a drop or a paste.
 */
export function EditClipSlot(props: EditClipSlotProps) {
  const { sourceId, clip, isBroken } = useEditClip()
  const boxRef = useRef<HTMLDivElement>(null)
  const isPreviewable = !isNil(clip) && !isBroken

  useEffect(() => {
    const element = boxRef.current

    if (isNil(element)) {
      return
    }

    return registerPickerAnchor('frames', element)
  }, [])

  const handlePress = (): void => {
    if (isPreviewable) {
      previewClip(clip)

      return
    }

    openClipPicker()
  }

  return (
    <ReferenceDropTarget containerRef={boxRef} onDrop={dropReference}>
      <div ref={boxRef} data-edit-clip="" className="mb-4 concentric glass-control p-1">
        <FrameSlotCard
          label="Video to edit"
          upload={clip}
          hasFrame={!isNil(sourceId)}
          isBroken={isBroken}
          isPreviewable={isPreviewable}
          isDisabled={false}
          isOptional={false}
          onPress={handlePress}
          onRemove={handleRemove}
          onVersionReplace={pickClip}
        />
        <EditClipNote clip={clip} error={props.error} />
      </div>
    </ReferenceDropTarget>
  )
}
