'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { CompareOverlay } from '@/features/history/compare/CompareOverlay'
import { useHistoryCompare } from '@/features/history/compare/use-history-compare'
import { useEditStack } from '@/features/history/details/use-edit-stack'
import {
  stageVersionIdOf,
  useHistoryVersionStore,
  viewedVersionOf,
} from '@/features/shared/history-version-store'
import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'
import {
  activeToolRunsFor,
  selectedToolRunFor,
  useToolRunTick,
} from '@/features/tools/tool-run-status'
import { thumbUrl } from '@/lib/api/media-urls'
import { type HistoryItem, isImageItem } from '@/lib/feed/output-items'
import { MediaStage, type StageBackdrop } from '@/ui/MediaStage'

import { toolRunStatusView } from '../status/status-view'
import { StatusOverlay } from '../status/StatusOverlay'
import { FocusBandOverlay } from './FocusBandOverlay'
import { HistoryModalContent } from './HistoryModalContent'
import { HistoryModalVersion } from './HistoryModalVersion'
import { RunBadge } from './RunBadge'
import type { HistoryNav } from './use-history-nav'
import { useSettledHoverVersion } from './use-settled-hover-version'

interface HistoryModalMediaProps {
  item: HistoryItem
  nav: HistoryNav
  toolbar: ReactNode
  backdrop: StageBackdrop
  onCancel: () => void
}

/**
 * Blurred thumb of the version on stage, undefined for the record cover.
 */
function versionBackdrop(
  item: HistoryItem,
  version: EditVersion | null,
): StageBackdrop | undefined {
  if (isNil(version)) {
    return undefined
  }

  const ref = editCoverRef({ recordId: item.recordId, versionId: version.id })

  return { kind: 'image', src: thumbUrl({ ref, w: 64, isBlurred: true }) }
}

/**
 * True when the stage shows the version the preview belongs to.
 * A null version means the stage shows the cover content.
 */
function isStageVersion(version: EditVersion | null, stageId: string | null): boolean {
  if (isNil(version)) {
    return !isNil(stageId)
  }

  return version.id === stageId
}

/**
 * Viewer stage: media content plus the held compare overlay.
 */
export function HistoryModalMedia(props: HistoryModalMediaProps) {
  const { item, backdrop } = props
  const compare = useHistoryCompare(item)
  const { stack } = useEditStack(item.recordId, item.versionCount > 0)

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  const hovered = useHistoryVersionStore((state) => {
    return state.hovered
  })

  useToolRunTick()

  const [run] = activeToolRunsFor(item.recordId)
  const selectedRun = selectedToolRunFor(item.recordId, viewed)

  let hoverTarget: EditVersion | null = null

  if (isImageItem(item)) {
    hoverTarget = viewedVersionOf(stack, hovered)
  }

  const hoveredVersion = useSettledHoverVersion({
    target: hoverTarget,
    recordId: item.recordId,
    recordKind: item.recordKind,
  })

  const version = hoveredVersion ?? viewedVersionOf(stack, viewed)
  const stageId = stageVersionIdOf({ item, viewed })
  const isPreviewStage = isStageVersion(version, stageId)

  const blurPreview = useBlurPreviewStore((state) => {
    if (state.recordId !== item.recordId || state.versionId !== stageId || !isPreviewStage) {
      return null
    }

    return state.image
  })

  return (
    <MediaStage
      className="rounded-control"
      backdrop={versionBackdrop(item, version) ?? backdrop}
      nav={props.nav}
      toolbar={props.toolbar}
    >
      <div data-viewer-item={item.id} className="contents">
        {isNil(version) && <HistoryModalContent item={item} onCancel={props.onCancel} />}
        {!isNil(version) && (
          <div data-version-stage={version.id} className="contents">
            <HistoryModalVersion
              recordId={item.recordId}
              recordKind={item.recordKind}
              version={version}
            />
          </div>
        )}
      </div>
      {!isNil(blurPreview) && (
        // eslint-disable-next-line @next/next/no-img-element -- The preview is a data URL sized by the server.
        <img
          src={blurPreview}
          alt=""
          data-blur-preview
          className="pointer-events-none absolute inset-0 size-full object-contain"
        />
      )}
      <FocusBandOverlay recordId={item.recordId} versionId={stageId} />
      {!isNil(selectedRun) && (
        <StatusOverlay
          view={toolRunStatusView(selectedRun)}
          fill
          className="absolute -inset-px z-10 rounded-[inherit] bg-surface"
        />
      )}
      <RunBadge run={run} selectedRun={selectedRun} className="top-3 left-3" />
      {!isNil(compare.mode) && !isNil(compare.selection) && (
        <CompareOverlay
          recordId={item.recordId}
          mode={compare.mode}
          selection={compare.selection}
        />
      )}
    </MediaStage>
  )
}
