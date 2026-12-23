import { isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import { isRecordSource } from '@/core/schemas/tool-record'
import { toolKindForRole, toolLabelForRole } from '@/core/tools/tool-catalog'

import type { ToolRunMeta, ToolRunSourcePreview } from './tool-run-types'

export function metaOf(
  body: ToolCreateBody,
  sourcePreview?: ToolRunSourcePreview,
): ToolRunMeta | null {
  const kind = toolKindForRole(body.role)

  if (isNil(kind)) {
    return null
  }

  const label = toolLabelForRole(body.role)
  const { source } = body

  if (!isRecordSource(source)) {
    // An upload run has no record yet. It still counts as a job, with no target.
    return { recordId: '', itemId: '', kind, label, body }
  }

  return {
    recordId: source.recordId,
    itemId: source.outputId ?? source.recordId,
    kind,
    label,
    body,
    sourcePreview,
  }
}
