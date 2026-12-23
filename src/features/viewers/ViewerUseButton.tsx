'use client'

import { ImagePlus } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'

import { focusGenerator } from '@/features/generator/focus-generator'
import { applyMedia } from '@/features/generator/media-actions'
import { type MediaTarget, mediaUse } from '@/features/generator/media-rules'
import { useGeneratorStore } from '@/features/generator/store/store'
import { addReferenceToActiveBar } from '@/features/image-generator/add-reference-to-active-bar'
import { referenceSourceFor } from '@/features/shared/history-version-store'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import { videoItem } from '@/lib/feed/output-items'
import { useAsyncAction } from '@/lib/use-async-action'
import { Tooltip } from '@/ui/Tooltip'

import { closeViewers } from './close-viewers'

interface ViewerUseButtonProps {
  target: MediaTarget
}

/**
 * Pins a record target to the version selected in the viewer.
 */
function targetWithVersion(target: MediaTarget): MediaTarget {
  if (target.kind !== 'record') {
    return target
  }

  const source = referenceSourceFor(videoItem(target.record))

  return { ...target, versionId: source.versionId }
}

/**
 * Adds the current media as a reference or start frame for the active generator mode.
 */
export function ViewerUseButton(props: ViewerUseButtonProps) {
  const { target } = props

  const state = useGeneratorStore(
    useShallow((store) => {
      return {
        tab: store.tab,
        presetId: store.presetId,
        references: store.references,
        frames: store.frames,
        uploadsById: store.uploadsById,
      }
    }),
  )

  const media = mediaUse(target, state)

  const apply = useAsyncAction(async () => {
    let isApplied = false

    if (target.kind === 'record' && state.tab === 'references') {
      isApplied = await addReferenceToActiveBar(videoItem(target.record))
    } else {
      isApplied = await applyMedia(targetWithVersion(target))
    }

    if (!isApplied) {
      return
    }

    closeViewers()
    focusGenerator()
  })

  return (
    <Tooltip content={media.reason}>
      <span className="inline-flex">
        <button
          type="button"
          disabled={media.isDisabled || apply.isRunning}
          onClick={apply.run}
          className={STAGE_PILL_CLASSES}
        >
          <ImagePlus size={16} aria-hidden />
          {media.label}
        </button>
      </span>
    </Tooltip>
  )
}
