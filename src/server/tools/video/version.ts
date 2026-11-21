import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolOutput } from '@/core/schemas/tool-record'

import { appendEditVersion } from '../../edits/append-version'
import { editRecordDir, editVersionFileName, editVersionRef } from '../../edits/edit-files'
import { copyAtomic } from '../../fs/export-files'
import type { SourceVideo } from './source'

interface PrimaryOutputParams {
  file: string
  width: number
  height: number
  durationSec: number
}

export interface PublishVersionParams {
  id: string
  source: SourceVideo
  root: EditVersion | null
  parentId: string | null
  tempOut: string
  container: string
  width: number
  height: number
  durationSec: number
  hasAlpha: boolean
  label: string
}

function primaryOutput(params: PrimaryOutputParams): ToolOutput {
  const { file, width, height, durationSec } = params

  return {
    index: 0,
    kind: 'video',
    file,
    role: 'primary',
    width,
    height,
    durationSec,
  }
}

/**
 * Writes the encoded video as a new stack version.
 * The cover and the record summary follow it.
 */
export async function publishVersion(params: PublishVersionParams): Promise<ToolOutput[]> {
  const {
    id,
    source,
    root,
    parentId,
    tempOut,
    container,
    width,
    height,
    durationSec,
    hasAlpha,
    label,
  } = params

  const versionId = randomUUID()
  const name = editVersionFileName({ versionId, ext: container })
  const dir = editRecordDir(source.recordId)
  const file = path.join(dir, name)

  await fs.mkdir(dir, { recursive: true })
  await copyAtomic(tempOut, file)

  await appendEditVersion({
    recordId: source.recordId,
    root,
    parentId,
    version: {
      id: versionId,
      parentId: null,
      toolId: id,
      file: editVersionRef({ recordId: source.recordId, name }),
      width,
      height,
      hasAlpha,
      durationSec,
      label,
      createdAt: new Date().toISOString(),
      status: 'completed',
    },
  })

  return [primaryOutput({ file, width, height, durationSec })]
}
