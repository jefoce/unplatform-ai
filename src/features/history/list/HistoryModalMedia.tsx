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
import { AlphaChecker } from '@/ui/AlphaChecker'
import { MediaStage, type StageBackdrop } from '@/ui/MediaStage'

import { toolRunStatusView } from '../status/status-view'
import { StatusOverlay } from '../status/StatusOverlay'
import { FocusBandOverlay } from './FocusBandOverlay'
import { HistoryModalStage } from './HistoryModalStage'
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
  const isRunSelected = !isNil(selectedRun)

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

  const isBlurPreviewVisible = !isNil(blurPreview)
  const hasStageAlpha = isNil(version) ? item.hasAlpha : version.hasAlpha

  const blurImage = (
    // eslint-disable-next-line @next/next/no-img-element -- The preview is a data URL sized by the server.
    <img
      src={blurPreview ?? undefined}
      alt=""
      data-blur-preview
      className="pointer-events-none absolute inset-0 size-full object-cover"
    />
  )

  let blurContent: ReactNode = blurImage

  if (hasStageAlpha) {
    blurContent = (
      <AlphaChecker className="pointer-events-none absolute inset-0">{blurImage}</AlphaChecker>
    )
  }

  const mediaOverlay = (
    <>
      {isBlurPreviewVisible && blurContent}
      <FocusBandOverlay recordId={item.recordId} versionId={stageId} />
    </>
  )

  let runOverlay: ReactNode = null

  if (!isNil(selectedRun)) {
    runOverlay = (
      <StatusOverlay view={toolRunStatusView(selectedRun)} fill hasEdgeProgress={false} />
    )
  }

  return (
    <MediaStage
      className="rounded-control"
      backdrop={versionBackdrop(item, version) ?? backdrop}
      nav={props.nav}
      toolbar={props.toolbar}
      stageOverlay={runOverlay}
    >
      <HistoryModalStage
        item={item}
        version={version}
        isSuspended={isRunSelected}
        onCancel={props.onCancel}
        overlay={mediaOverlay}
        isMediaHidden={isBlurPreviewVisible}
      />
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
