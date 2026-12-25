'use client'

import { isNil } from 'lodash-es'

import { cancelGeneration } from '@/features/generator/generate/cancel-generation'
import { handleDismissMaskRun, handleRetryMaskRun } from '@/features/image-generator/retry-mask-run'
import { useModelDownload } from '@/features/models/use-model-download'
import { useTransfers } from '@/features/models/use-transfers'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { applyOpenRecordAtVersion } from '@/features/shared/open-record-at-version'
import { useTimelineExportJob } from '@/features/shared/timeline-export-job'
import { currentWorkspaceTab, setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { openToolPanel } from '@/features/tools/open-tool-panel'
import { cancelToolRun, dismissToolRun } from '@/features/tools/tool-run-status'
import { rerunToolRun } from '@/features/tools/tool-run-stopped'
import { toastError } from '@/lib/notify'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { cancelImageGrace } from '../actions/image-actions'
import { stopRecord } from '../actions/record-menu-actions'
import type { JobCancel, JobEntry, TimelineJobCancel } from './job-types'
import { JobsPopover } from './JobsPopover'
import { JobsTrigger } from './JobsTrigger'
import { useJobs } from './use-jobs'

function openJob(entry: JobEntry): void {
  const target = entry.target

  if (isNil(target)) {
    return
  }

  // The viewer belongs to the History of the other two tabs.
  if (currentWorkspaceTab() === 'timeline') {
    setWorkspaceTab(target.recordKind)
  }

  if (target.kind === 'history') {
    if (!isNil(target.versionId)) {
      applyOpenRecordAtVersion({
        recordId: target.recordId,
        versionId: target.versionId,
        kind: target.recordKind,
        selectedId: target.itemId,
      })

      return
    }

    useHistoryViewerStore.getState().openRecord({ id: target.itemId, kind: target.recordKind })

    return
  }

  openToolPanel({
    itemId: target.itemId,
    kind: target.recordKind,
    recordId: target.recordId,
    versionId: target.versionId,
    tool: target.toolKind,
  })
}

/**
 * Runs a stopped tool again from its stored source and options.
 */
function handleRetry(entry: JobEntry): void {
  const retry = entry.retry

  if (isNil(retry)) {
    return
  }

  if (retry.kind === 'timeline-save') {
    useTimelineExportJob.getState().job?.onSave()

    return
  }

  if (retry.kind === 'mask') {
    handleRetryMaskRun(retry.recordId)

    return
  }

  void rerunToolRun(retry.runId).catch(toastError)
}

/** True when the job was the export of the timeline. */
function cancelTimelineExport(cancel: JobCancel): cancel is TimelineJobCancel {
  if (cancel.kind !== 'timeline') {
    return false
  }

  useTimelineExportJob.getState().job?.onCancel()

  return true
}

interface JobsButtonProps {
  className?: string
}

/**
 * Jobs button and popover for every workspace tab.
 * Reads running and waiting work across both feeds, tools and every download.
 */
export function JobsButton(props: JobsButtonProps) {
  const downloads = useModelDownload()
  const { transfers, stop } = useTransfers()
  const entries = useJobs(downloads.models, transfers)

  const hasActive = entries.some((entry) => {
    return entry.group === 'running'
  })

  const handleCancel = (entry: JobEntry) => {
    const cancel = entry.cancel

    if (isNil(cancel) || cancelTimelineExport(cancel)) {
      return
    }

    if (cancel.kind === 'video') {
      if (cancel.mode === 'custom') {
        void stopRecord(cancel.record)
      } else {
        void cancelGeneration(cancel.recordId)
      }

      return
    }

    if (cancel.kind === 'image') {
      void cancelImageGrace(cancel.recordId)

      return
    }

    if (cancel.kind === 'tool') {
      void cancelToolRun(cancel.runId)

      return
    }

    if (cancel.kind === 'tool-dismiss') {
      dismissToolRun(cancel.runId)

      return
    }

    if (cancel.kind === 'mask-dismiss') {
      handleDismissMaskRun(cancel.recordId)

      return
    }

    if (cancel.kind === 'transfer') {
      void stop(cancel.stop)

      return
    }

    void downloads.cancel(cancel.modelId)
  }

  return (
    <Popover>
      <div className="flex h-10 items-center">
        <PopoverTrigger asChild>
          <JobsTrigger className={props.className} count={entries.length} hasActive={hasActive} />
        </PopoverTrigger>
      </div>
      <PopoverContent align="end" className="w-80">
        <JobsPopover
          entries={entries}
          onOpen={openJob}
          onCancel={handleCancel}
          onRetry={handleRetry}
        />
      </PopoverContent>
    </Popover>
  )
}
