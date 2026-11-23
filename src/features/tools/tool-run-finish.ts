'use client'

import { isNil } from 'lodash-es'

import {
  type ToolRecord,
  type ToolRecordSource,
  ToolRecordSourceSchema,
} from '@/core/schemas/tool-record'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { getEditStack } from '@/lib/api/edits'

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

  if (isNil(versionId) || !isPreviewOpen(source)) {
    return { versionId, isSelected: false }
  }

  useHistoryVersionStore.getState().openVersion({ recordId: source.recordId, versionId })

  return { versionId, isSelected: true }
}
