'use client'

import { useEffect, useRef } from 'react'
import { isEmpty, isNil, sumBy } from 'lodash-es'

import { attachedOutputId } from '@/core/media/attached-output'
import type { KindExtensions } from '@/core/media/media-kinds'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import { getPreset } from '@/core/presets'
import type { UploadItem } from '@/core/schemas/upload-item'
import { presetForTab } from '@/core/video-edit/edit-preset'
import { pickerAnchor, registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import { runOutputOnce } from '@/features/media-picker/picker/picker-run'
import {
  extensionsFromLimits,
  openMediaPicker,
  outputIdentity,
  type PickerCandidate,
  type PickerOutputCandidate,
} from '@/features/media-picker/picker/store'
import { ReferenceDropTarget } from '@/features/shared/references/ReferenceDropTarget'
import { useUploadsById } from '@/features/shared/use-uploads-by-id'

import { applyUploadReference, linkPickerOutput } from '../media-actions'
import { referenceBlockReason, referenceRoom } from '../reference-rules'
import { useGeneratorStore } from '../store/store'
import { dropReference } from './drop-reference'
import { ReferencesEmpty } from './ReferencesEmpty'
import { ReferencesGrid } from './ReferencesGrid'
import { SceneReferenceButton } from './SceneReferenceButton'

function useReferenceIds(): string[] {
  return useGeneratorStore((state) => {
    return state.references
  })
}

function getReferenceIds(): string[] {
  return useGeneratorStore.getState().references
}

const useReferenceUploadsById = () => {
  return useUploadsById(useGeneratorStore)
}

/** Reason an upload cannot be attached, null when it can. */
function referenceCanAdd(item: PickerCandidate): string | null {
  const state = useGeneratorStore.getState()
  const preset = presetForTab(getPreset(state.presetId), state.tab)

  const room = referenceRoom({
    preset,
    references: state.references,
    uploadsById: state.uploadsById,
  })

  if (item.kind === 'unknown') {
    return null
  }

  return referenceBlockReason({
    kind: item.kind,
    max: preset.references[item.kind],
    room: room[item.kind],
  })
}

/** Attaches an upload, or removes it when already attached. */
function toggleReference(item: UploadItem): void {
  const state = useGeneratorStore.getState()

  if (state.references.includes(item.id)) {
    state.removeReference(item.id)

    return
  }

  state.addReferences([item])
}

/** Attaches an upload once, leaving an attached one in place. */
function addReference(item: UploadItem): void {
  useGeneratorStore.getState().addReferences([item])
}

/** Reason a saved generation cannot be attached, null when it has room. */
function canAddOutput(candidate: PickerOutputCandidate): string | null {
  const state = useGeneratorStore.getState()
  const preset = presetForTab(getPreset(state.presetId), state.tab)

  const room = referenceRoom({
    preset,
    references: state.references,
    uploadsById: state.uploadsById,
  })

  return referenceBlockReason({
    kind: candidate.recordKind,
    max: preset.references[candidate.recordKind],
    room: room[candidate.recordKind],
  })
}

function attachedReferenceId(candidate: PickerOutputCandidate): string | null {
  const { references, uploadsById } = useGeneratorStore.getState()

  return attachedOutputId({
    output: outputIdentity(candidate),
    attachedIds: references,
    uploadsById,
  })
}

async function toggleReferenceOutput(candidate: PickerOutputCandidate): Promise<void> {
  const attachedId = attachedReferenceId(candidate)

  if (!isNil(attachedId)) {
    useGeneratorStore.getState().removeReference(attachedId)

    return
  }

  await runOutputOnce(candidate, async (isCurrent) => {
    const upload = await linkPickerOutput(candidate)

    if (isNil(upload) || !isCurrent()) {
      return false
    }

    return applyUploadReference(upload) === 'added'
  })
}

interface OpenReferencesPickerParams {
  kinds: MediaKind[]
  extensions?: KindExtensions
}

/** Opens reference picking in toggle mode. */
function openReferencesPicker(params: OpenReferencesPickerParams): void {
  const { kinds, extensions } = params

  if (isEmpty(kinds)) {
    return
  }

  openMediaPicker({
    openerKey: 'references:add',
    kinds,
    extensions,
    anchor: pickerAnchor('references'),
    mode: {
      kind: 'toggle',
      useSelectedIds: useReferenceIds,
      getSelectedIds: getReferenceIds,
      useUploadsById: useReferenceUploadsById,
      canAdd: referenceCanAdd,
      onToggle: toggleReference,
      onAdd: addReference,
    },
    output: {
      canAdd: canAddOutput,
      selection: { useIds: useReferenceIds, attachedId: attachedReferenceId },
      onToggle: toggleReferenceOutput,
    },
  })
}

interface ReferencesBoxProps {
  isUploadsLoading?: boolean
}

/** References tab: limits, thumbs, reorder, drag-drop and mention insert. */
export function ReferencesBox(props: ReferencesBoxProps) {
  const { isUploadsLoading } = props

  const presetId = useGeneratorStore((state) => {
    return state.presetId
  })

  const tab = useGeneratorStore((state) => {
    return state.tab
  })

  const preset = presetForTab(getPreset(presetId), tab)

  const extensions = extensionsFromLimits(preset.referenceLimits)

  const references = useGeneratorStore((state) => {
    return state.references
  })

  const uploadsById = useGeneratorStore((state) => {
    return state.uploadsById
  })

  const room = referenceRoom({ preset, references, uploadsById })

  const kinds = MEDIA_KINDS.filter((kind) => {
    return preset.references[kind] > 0
  })

  const max = sumBy(MEDIA_KINDS, (kind) => {
    return room[kind]
  })

  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = boxRef.current

    if (isNil(element)) {
      return
    }

    return registerPickerAnchor('references', element)
  }, [])

  const handlePick = (): void => {
    openReferencesPicker({ kinds, extensions })
  }

  return (
    <ReferenceDropTarget containerRef={boxRef} onDrop={dropReference}>
      <div ref={boxRef} data-references-box>
        {!isEmpty(references) && (
          <ReferencesGrid
            preset={preset}
            extensions={extensions}
            max={max}
            isUploadsLoading={isUploadsLoading}
            onPick={handlePick}
          />
        )}
        {isEmpty(references) && <ReferencesEmpty preset={preset} onPick={handlePick} />}
        {(room.video > 0 || room.image > 0) && <SceneReferenceButton />}
      </div>
    </ReferenceDropTarget>
  )
}
