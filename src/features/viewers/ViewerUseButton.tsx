'use client'

import { isNil } from 'lodash-es'
import { ImagePlus } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'

import { focusGenerator } from '@/features/generator/focus-generator'
import { applyMedia } from '@/features/generator/media-actions'
import { type MediaTarget, mediaUse } from '@/features/generator/media-rules'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { useGeneratorStore } from '@/features/generator/store/store'
import { addReferenceToActiveBar } from '@/features/image-generator/add-reference-to-active-bar'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { referenceSourceFor, useHistoryVersionStore } from '@/features/shared/history-version-store'
import type { ReferenceOutcome } from '@/features/shared/reference-outcome'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import { useWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { videoItem } from '@/lib/feed/video-item'
import { useAsyncAction } from '@/lib/use-async-action'
import { Tooltip } from '@/ui/Tooltip'

import { viewerCloser } from './close-viewers'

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

/** True while the open workspace has a tool in its prompt bar. */
function useIsToolActive(): boolean {
  const tab = useWorkspaceTab()

  const imageTool = useImageToolModeStore((state) => {
    return state.toolKind
  })

  const videoTool = useVideoToolModeStore((state) => {
    return state.toolKind
  })

  const toolKind = tab === 'video' ? videoTool : imageTool

  return !isNil(toolKind)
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
        editSource: store.editSource,
        uploadsById: store.uploadsById,
      }
    }),
  )

  // The button names the slot of the shown version, so it follows the viewed one.
  useHistoryVersionStore((store) => {
    return store.viewed
  })

  const shownTarget = targetWithVersion(target)
  const isToolInput = useIsToolActive() && target.kind === 'record' && state.tab === 'references'
  let media = mediaUse(shownTarget, state)

  // A tool takes the video as its input, so attached references and their limit do not matter.
  if (isToolInput) {
    media = { label: media.label, isDisabled: false, reason: media.label }
  }

  const apply = useAsyncAction(async () => {
    const closeViewer = viewerCloser()
    let outcome: ReferenceOutcome

    if (target.kind === 'record' && state.tab === 'references') {
      outcome = await addReferenceToActiveBar(videoItem(target.record))
    } else {
      outcome = await applyMedia(shownTarget)
    }

    if (outcome === 'added' && closeViewer()) {
      focusGenerator()
    }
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
