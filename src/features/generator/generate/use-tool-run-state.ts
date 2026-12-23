'use client'

import { isNil } from 'lodash-es'

import { progressPhaseOfRun, progressView } from '@/core/progress'
import type { ToolKind } from '@/core/tools/tool-kind'
import { toolErrorText } from '@/core/tools/tool-types'
import { useToolFooterState } from '@/features/tools/tool-footer-state'
import { runEntries } from '@/features/tools/tool-run'
import { cancelToolRun, dismissToolRun } from '@/features/tools/tool-run-status'
import type { ToolRunEntry } from '@/features/tools/tool-run-types'

import { forgetBarToolRun, useBarToolRunId } from './bar-tool-run'

interface BarRunTextParams {
  entry: ToolRunEntry
  label: string
}

export function barRunText(params: BarRunTextParams): string {
  const { entry, label } = params
  const record = entry.record

  if (isNil(record)) {
    return label
  }

  if (record.status === 'waiting') {
    if (isNil(record.waitingFor)) {
      return 'Waiting'
    }

    return `Waiting · ${record.waitingFor}`
  }

  const view = progressView({
    phase: progressPhaseOfRun({ status: record.status, isWaiting: false }),
    progress: record.progress ?? null,
  })

  if (view.kind === 'ring') {
    return `${label} ${String(Math.round(view.value))}%`
  }

  return label
}

function uploadRunIdOf(recordId: string | null, barRunId: string | null): string | null {
  if (!isNil(recordId)) {
    return null
  }

  return barRunId
}

function runEntryOf(runId: string | null): ToolRunEntry | null {
  if (isNil(runId)) {
    return null
  }

  return runEntries.get(runId) ?? null
}

function uploadFailureOf(entry: ToolRunEntry | null): string | null {
  if (isNil(entry)) {
    return null
  }

  if (!isNil(entry.error)) {
    return entry.error.message
  }

  if (entry.record?.status === 'failed') {
    return toolErrorText(entry.record.error)
  }

  return null
}

export interface ToolRunStateParams {
  toolKind: ToolKind | null
  recordId: string | null
  label: string
}

export interface ToolRunState {
  isRunning: boolean
  isFailed: boolean
  text: string
  message: string | null
  cancel: () => void
  dismiss: () => void
}

/**
 * Shared tool run state. The activity store supplies the phase, the latest run
 * supplies the cancel and dismiss actions, and upload inputs read their bar run.
 */
export function useToolRunState(params: ToolRunStateParams): ToolRunState {
  const { toolKind, recordId, label } = params

  const footer = useToolFooterState({ toolKind, recordId, label })
  const barRunId = useBarToolRunId(toolKind)
  const uploadRunId = uploadRunIdOf(recordId, barRunId)
  const uploadEntry = runEntryOf(uploadRunId)
  const isUploadRunning = !isNil(uploadEntry) && !uploadEntry.isDone
  const uploadMessage = uploadFailureOf(uploadEntry)
  const isRunning = footer.isActive || isUploadRunning
  const isFailed = !isRunning && (footer.isFailed || !isNil(uploadMessage))

  let text = footer.text

  if (isFailed) {
    text = label
  } else if (!footer.isActive && !isNil(uploadEntry)) {
    text = barRunText({ entry: uploadEntry, label })
  }

  const message = footer.isFailed ? footer.message : uploadMessage

  const cancel = (): void => {
    if (!isNil(footer.run)) {
      void cancelToolRun(footer.run.id)

      return
    }

    if (!isNil(uploadRunId)) {
      void cancelToolRun(uploadRunId)
    }
  }

  const dismiss = (): void => {
    if (footer.isFailed && !isNil(footer.run)) {
      dismissToolRun(footer.run.id)

      return
    }

    if (!isNil(toolKind) && !isNil(uploadMessage) && !isNil(uploadRunId)) {
      dismissToolRun(uploadRunId)
      forgetBarToolRun(toolKind, uploadRunId)
    }
  }

  return {
    isRunning,
    isFailed,
    text,
    message,
    cancel,
    dismiss,
  }
}
