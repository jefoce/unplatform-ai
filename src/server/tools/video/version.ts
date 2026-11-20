import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolOutput } from '@/core/schemas/tool-record'

import { editRecordDir, editVersionFileName, editVersionRef } from '../../edits/edit-files'
import { syncRecordEditSummary } from '../../edits/record-summary'
import { copyAtomic } from '../../fs/export-files'
import { readEditStack, saveEditStack } from '../../repos/edit-stacks'
import { withLock } from '../../sync/lock'
import type { SourceVideo } from './source'

interface AppendVersionParams {
  source: SourceVideo
  version: EditVersion
  root: EditVersion | null
}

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
  tempOut: string
  container: string
  width: number
  height: number
  durationSec: number
  hasAlpha: boolean
  label: string
}

async function appendVersion(params: AppendVersionParams): Promise<void> {
  const { source, version, root } = params

  await withLock(source.recordId, async () => {
    let base = await readEditStack(source.recordId)

    if (isNil(base)) {
      if (isNil(root)) {
        throw new Error(`No edit stack for ${source.recordId}`)
      }

      base = { recordId: source.recordId, coverId: root.id, versions: [root] }
    }

    const next: EditVersion = { ...version, parentId: source.parentVersionId ?? base.coverId }

    await saveEditStack({
      recordId: source.recordId,
      coverId: next.id,
      versions: [...base.versions, next],
    })
  })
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
  const { id, source, root, tempOut, container, width, height, durationSec, hasAlpha, label } =
    params

  const versionId = randomUUID()
  const name = editVersionFileName({ versionId, ext: container })
  const dir = editRecordDir(source.recordId)
  const file = path.join(dir, name)

  await fs.mkdir(dir, { recursive: true })
  await copyAtomic(tempOut, file)

  await appendVersion({
    source,
    root,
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

  await syncRecordEditSummary(source.recordId)

  return [primaryOutput({ file, width, height, durationSec })]
}
