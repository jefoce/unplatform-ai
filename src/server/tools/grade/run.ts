import 'server-only'

import { isNil } from 'lodash-es'

import { engineGradeOf, stillGrade } from '@/core/grade/grade'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolOutput } from '@/core/tools/tool-output'
import { isVideoToolRole } from '@/core/tools/tool-types'

import { HttpError } from '../../errors'
import { loadTool } from '../../repos/tools'
import { assertVideoToolReady } from '../availability'
import { toolRunId } from '../common'
import { resolveToolSource } from '../source'
import { runGradeImage } from './image'
import { runGradeVideo } from './video'

interface RunGradeToolParams {
  id: string
  signal: AbortSignal
}

/**
 * Grade runner for the tool queue, for pictures and clips.
 */
export async function runGradeTool(params: RunGradeToolParams): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (isNil(record.grade)) {
    throw new HttpError(400, 'This run has no grade settings')
  }

  const { label } = TOOL_CATALOG.grade
  const fromVersionId = record.fromVersionId ?? null

  if (!isVideoToolRole(record.role)) {
    const source = await resolveToolSource({ record, fromVersionId, kind: 'image', action: label })
    const settings = engineGradeOf(stillGrade(record.grade))
    const output = await runGradeImage({ sourcePath: source.file, settings, signal })

    return [{ ...output, label }]
  }

  await assertVideoToolReady()

  const source = await resolveToolSource({ record, fromVersionId, kind: 'video' })

  const output = await runGradeVideo({
    id,
    runId: toolRunId(record),
    sourcePath: source.file,
    settings: engineGradeOf(record.grade),
    signal,
  })

  return [{ ...output, label }]
}
