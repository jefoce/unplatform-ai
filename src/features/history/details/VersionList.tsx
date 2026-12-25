'use client'

import { isEmpty, isNil } from 'lodash-es'

import type { ClipboardKind } from '@/core/clipboard'
import { flattenVersionTree } from '@/core/edits/version-tree'
import type { RecordKind } from '@/core/feed/grid-item'
import type { PixelSize } from '@/core/media/geometry'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import { canCancelRun, graceDelayMs } from '@/core/submit-state'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { cancelGeneration } from '@/features/generator/generate/cancel-generation'
import { type MaskRun, useActiveMaskRuns } from '@/features/image-generator/mask-runs'
import {
  type CurrentIds,
  useHistoryVersionStore,
  type ViewedVersion,
  viewedVersionIdOf,
  viewedVersionOf,
} from '@/features/shared/history-version-store'
import { cancelToolRun } from '@/features/tools/tool-run-status'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { useStoppedToolRuns } from '@/features/tools/use-stopped-tool-runs'
import { copyMediaToClipboard } from '@/lib/clipboard'
import { toastError } from '@/lib/notify'
import { useHoverPreview } from '@/lib/use-hover-preview'

import { downloadEditVersion } from '../actions/edit-version-actions'
import { cancelImageGrace } from '../actions/image-actions'
import { useCardRuns } from '../edit-runs/card-run-hooks'
import { isVideoEditRun } from '../edit-runs/edit-run-view'
import { EditStripList } from './EditStripList'
import { EditStripPending } from './EditStripPending'
import { ResetOriginalButton } from './ResetOriginalButton'
import { useEditStack } from './use-edit-stack'
import { useEditStripActions } from './use-edit-strip-actions'

interface VersionListProps {
  recordId: string
  recordKind: RecordKind
  hasEdits: boolean
  isCompact?: boolean
}

interface CurrentIdsParams {
  stack: EditStack
  runs: ToolRunView[]
  viewed: ViewedVersion | null
}

/**
 * The version row to highlight, or the run row while its run is selected.
 */
function currentIdsOf(params: CurrentIdsParams): CurrentIds {
  const { stack, runs, viewed } = params
  const viewedId = viewedVersionIdOf(stack.recordId, viewed)

  const activeRun = runs.find((run) => {
    return run.id === viewedId
  })

  if (!isNil(activeRun)) {
    return { currentVersionId: null, currentRunId: activeRun.id }
  }

  const version = viewedVersionOf(stack, viewed)

  return { currentVersionId: version?.id ?? stack.coverId, currentRunId: null }
}

/**
 * Source size a mask run keeps, or null before the stack or size is known.
 */
function sizeOfVersion(stack: EditStack | null, versionId: string): PixelSize | null {
  if (isNil(stack)) {
    return null
  }

  const version = stack.versions.find((entry) => {
    return entry.id === versionId
  })

  if (isNil(version) || version.width <= 0 || version.height <= 0) {
    return null
  }

  return { width: version.width, height: version.height }
}

/**
 * Pending version row for a running mask run, keyed by its mask record id.
 */
function maskRunView(run: MaskRun, size: PixelSize | null): ToolRunView {
  const status = run.isFailed ? 'failed' : 'running'
  let error: Error | null = null

  if (run.isFailed) {
    error = new Error(run.error ?? 'Mask edit failed')
  }

  const graceMs = graceDelayMs(run.graceNotBefore ?? undefined)

  return {
    id: run.id,
    recordId: run.attachedTo.recordId,
    itemId: run.id,
    kind: 'mask',
    label: TOOL_CATALOG.mask.label,
    status,
    progress: null,
    etaSeconds: null,
    waitingFor: null,
    error,
    outcome: null,
    role: 'mask_apply',
    engine: 'builtin',
    source: {
      recordKind: 'image',
      recordId: run.attachedTo.recordId,
      outputId: run.attachedTo.versionId,
    },
    inputs: { maskIds: [run.id], invert: false, grow: 0, feather: 0 },
    binding: null,
    provider: run.provider,
    estimatedUsd: run.estimatedUsd,
    size,
    isDone: false,
    isFailed: run.isFailed,
    isCancelled: false,
    isWaiting: false,
    isInterrupted: false,
    canCancel: canCancelRun({ kind: 'mask', provider: run.provider ?? 'openrouter', graceMs }),
    graceNotBefore: run.graceNotBefore ?? undefined,
  }
}

function stripClass(isCompact: boolean): string {
  const base = 'mt-3 flex flex-col border-t border-divider pt-2'

  if (isCompact) {
    return `${base} shrink-0`
  }

  return `${base} min-h-0 grow basis-0`
}

interface PreviewEditVersionParams {
  recordId: string
  recordKind: RecordKind
  version: EditVersion | null
}

function previewEditVersion(params: PreviewEditVersionParams): void {
  const { recordId, recordKind, version } = params

  if (recordKind !== 'image') {
    return
  }

  if (isNil(version)) {
    useHistoryVersionStore.getState().previewVersion(null)

    return
  }

  useHistoryVersionStore.getState().previewVersion({ recordId, versionId: version.id })
}

/**
 * Hover preview that stays on the stage while the pointer moves between rows.
 * The list starts the clear only when the pointer leaves it.
 */
function useVersionPreview(
  recordId: string,
  recordKind: RecordKind,
): (version: EditVersion | null) => void {
  const hoverPreview = useHoverPreview(() => {
    previewEditVersion({ recordId, recordKind, version: null })
  })

  return (version: EditVersion | null): void => {
    if (isNil(version)) {
      hoverPreview.release()

      return
    }

    hoverPreview.hold()
    previewEditVersion({ recordId, recordKind, version })
  }
}

/**
 * Flat version list for one history card, oldest first.
 */
export function VersionList(props: VersionListProps) {
  const { recordId, recordKind, hasEdits, isCompact = false } = props
  const { stack, mutate } = useEditStack(recordId, hasEdits)

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  const actions = useEditStripActions({ recordId, recordKind, stack, mutate })

  useStoppedToolRuns()
  const handlePreview = useVersionPreview(recordId, recordKind)

  const activeRuns = useCardRuns(recordId)
  const maskRuns = useActiveMaskRuns(recordId)

  const runs = [
    ...activeRuns,
    ...maskRuns.map((run) => {
      return maskRunView(run, sizeOfVersion(stack, run.attachedTo.versionId))
    }),
  ]

  const handleCopyVersion = (version: EditVersion) => {
    const kind: ClipboardKind = recordKind === 'video' ? 'video' : 'image'

    const handleDownload = () => {
      downloadEditVersion(recordId, version.id)
    }

    void copyMediaToClipboard({
      kind,
      recordId,
      outputId: null,
      versionId: version.id,
      onDownload: handleDownload,
    })
  }

  const handleCancelRun = (id: string) => {
    const maskRun = maskRuns.find((run) => {
      return run.id === id
    })

    if (!isNil(maskRun)) {
      void cancelImageGrace(id).catch(toastError)

      return
    }

    const isEdit = activeRuns.some((run) => {
      return run.id === id && isVideoEditRun(run)
    })

    if (isEdit) {
      void cancelGeneration(id)

      return
    }

    void cancelToolRun(id)
  }

  if (isNil(stack)) {
    if (isEmpty(runs)) {
      return null
    }

    return <EditStripPending recordId={recordId} runs={runs} onCancel={handleCancelRun} />
  }

  const rows = flattenVersionTree(stack.versions)

  if (rows.length < 2 && isEmpty(runs)) {
    return null
  }

  const currentIds = currentIdsOf({ stack, runs, viewed })

  return (
    <div className={stripClass(isCompact)} data-edit-strip="">
      <div className="flex shrink-0 items-center justify-between px-2 pb-1">
        <p className="text-xxs font-medium tracking-wider text-fg-3 uppercase">Versions</p>
        <ResetOriginalButton recordKind={recordKind} stack={stack} />
      </div>
      <EditStripList
        rows={rows}
        runs={runs}
        fromNumber={rows.length + 1}
        coverId={stack.coverId}
        currentIds={currentIds}
        recordKind={recordKind}
        isCompact={isCompact}
        actions={actions}
        onPreview={handlePreview}
        onCopy={handleCopyVersion}
        onCancelRun={handleCancelRun}
      />
    </div>
  )
}
