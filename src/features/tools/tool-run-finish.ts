'use client'

import { isNil } from 'lodash-es'

import {
  type ToolRecord,
  type ToolRecordSource,
  ToolRecordSourceSchema,
} from '@/core/schemas/tool-record'
import { useHistoryVersionStore, viewedVersionIdOf } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { getEditStack } from '@/lib/api/edits'

import { activeToolRunsFor } from './tool-run-status'

interface ToolRunFinishParams {
  records: ToolRecord[]
  refreshStack: (recordId: string) => Promise<unknown>
}

interface VersionOfToolParams {
  recordId: string
  toolId: string
}

export interface ToolRunOutcome {
  versionId: string | null
  isSelected: boolean
}

function recordSourceOf(record: ToolRecord): ToolRecordSource | null {
  const parsed = ToolRecordSourceSchema.safeParse(record.source)

  if (!parsed.success) {
    return null
  }

  return parsed.data
}

function isPreviewOpen(source: ToolRecordSource): boolean {
  const selectedId = useHistoryViewerStore.getState().selectedId

  if (isNil(selectedId)) {
    return false
  }

  if (source.recordKind === 'video') {
    return selectedId === source.recordId
  }

  if (isNil(source.outputId)) {
    return false
  }

  return selectedId === source.outputId
}

/**
 * True while the viewed version is a newer active run of the same record.
 * A late completion must not pull the selection off a run the user just started.
 */
function isNewerRunSelected(recordId: string): boolean {
  const viewedId = viewedVersionIdOf(recordId, useHistoryVersionStore.getState().viewed)

  if (isNil(viewedId)) {
    return false
  }

  return activeToolRunsFor(recordId).some((run) => {
    return run.id === viewedId
  })
}

async function versionOfTool(params: VersionOfToolParams): Promise<string | null> {
  const { recordId, toolId } = params

  const stack = await getEditStack(recordId).catch(() => {
    return null
  })

  if (isNil(stack)) {
    return null
  }

  const version = stack.versions.find((entry) => {
    return entry.toolId === toolId
  })

  if (isNil(version)) {
    return null
  }

  return version.id
}

/**
 * Refreshes each finished stack and opens the new version while the preview shows it.
 */
export async function finishToolRun(params: ToolRunFinishParams): Promise<ToolRunOutcome> {
  const { records, refreshStack } = params

  const recordIds = [
    ...new Set(
      records.flatMap((record) => {
        const source = recordSourceOf(record)

        if (isNil(source)) {
          return []
        }

        return [source.recordId]
      }),
    ),
  ]

  await Promise.all(
    recordIds.map((recordId) => {
      return refreshStack(recordId)
    }),
  )

  const completed = records.find((record) => {
    return record.status === 'completed'
  })

  if (isNil(completed)) {
    return { versionId: null, isSelected: false }
  }

  const source = recordSourceOf(completed)

  if (isNil(source)) {
    return { versionId: null, isSelected: false }
  }

  const versionId = await versionOfTool({ recordId: source.recordId, toolId: completed.id })

  if (isNil(versionId) || !isPreviewOpen(source) || isNewerRunSelected(source.recordId)) {
    return { versionId, isSelected: false }
  }

  useHistoryVersionStore.getState().openVersion({ recordId: source.recordId, versionId })

  return { versionId, isSelected: true }
}
