import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { EDIT_VERSION_LABEL, EDIT_VERSION_TOOL_ID } from '@/core/edits/edit-stack-types'
import type { AttachedTo } from '@/core/schemas/attached-to'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord, RecordOutput } from '@/core/schemas/generation-record'

import { appendEditVersion } from '../edits/append-version'
import { isVersionCommitted } from '../edits/committed-version'
import { syncRecordEditSummary } from '../edits/record-summary'
import { editRecordDir, editVersionFileName, editVersionRef } from '../fs/edit-files'
import { copyAtomic } from '../fs/export-files'
import { exists } from '../fs/stat'
import { removeThumbsForRefs } from '../media/thumb-cleanup'
import { downloadPaths } from '../paths'
import { readEditStackStrict } from '../repos/edit-stacks'
import { getGeneration, loadGenerationStrict, updateGeneration } from '../repos/generations'
import { withLock } from '../sync/lock'
import { rootVersion } from '../tools/source'
import { resolveSource } from '../tools/video/source'
import { videoMediaRefs } from './record-cascade'
import { cancelToolsForRecords } from './tool-queue'

interface SaveEditResultParams {
  record: GenerationRecord
  video: string
  output: RecordOutput
}

interface AppendParams extends SaveEditResultParams {
  attachedTo: AttachedTo
  stack: EditStack | null
}

/**
 * Version the edit started from. A video that had no versions then starts from its original.
 */
function parentIdOf(attachedTo: AttachedTo, stack: EditStack | null): string | null {
  if (attachedTo.versionId !== attachedTo.recordId) {
    return attachedTo.versionId
  }

  const original = stack?.versions.find((version) => {
    return isNil(version.parentId)
  })

  return original?.id ?? null
}

async function rootOf(recordId: string, stack: EditStack | null): Promise<EditVersion | null> {
  if (!isNil(stack)) {
    return null
  }

  const source = await resolveSource({
    source: { recordKind: 'video', recordId },
    fromVersionId: null,
  })

  return rootVersion(source)
}

async function appendResult(params: AppendParams): Promise<void> {
  const { record, video, output, attachedTo, stack } = params
  const { recordId } = attachedTo
  const root = await rootOf(recordId, stack)
  const versionId = randomUUID()
  const name = editVersionFileName({ versionId, ext: path.extname(video) })
  const dir = editRecordDir(recordId)
  const file = path.join(dir, name)

  await fs.mkdir(dir, { recursive: true })
  await copyAtomic(video, file)

  const parentId = parentIdOf(attachedTo, stack)

  try {
    await appendEditVersion({
      recordId,
      root,
      parentId,
      version: {
        id: versionId,
        parentId,
        toolId: EDIT_VERSION_TOOL_ID,
        file: editVersionRef({ recordId, name }),
        width: output.width ?? 0,
        height: output.height ?? 0,
        hasAlpha: false,
        durationSec: output.durationSec,
        generationId: record.id,
        label: EDIT_VERSION_LABEL,
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    })
  } catch (error) {
    if (!(await isVersionCommitted(recordId, versionId))) {
      await fs.unlink(file).catch(() => {})
    }

    throw error
  }
}

interface RepairParams {
  saved: EditVersion
  video: string
  recordId: string
}

/**
 * Finishes an append that stopped half way: puts a missing file back from the download and
 * brings the record summary up to date.
 */
async function repairResult(params: RepairParams): Promise<void> {
  const { saved, video, recordId } = params
  const file = path.join(editRecordDir(recordId), path.basename(saved.file))

  if (!(await exists(file))) {
    await copyAtomic(video, file)
  }

  await syncRecordEditSummary(recordId)
}

/**
 * Adds a finished edit to the versions of the video it changed.
 * Returns the target to keep on the record, or undefined when the video is gone and the
 * paid result has to stand as an item of its own.
 */
export async function saveEditResult(
  params: SaveEditResultParams,
): Promise<AttachedTo | undefined> {
  const { record } = params
  const { attachedTo } = record

  if (isNil(attachedTo)) {
    return undefined
  }

  return withLock(`edit-result:${attachedTo.recordId}`, async () => {
    // Only a video that is gone for sure lets its result stand alone.
    const source = await loadGenerationStrict(attachedTo.recordId)

    if (isNil(source)) {
      return
    }

    const stack = await readEditStackStrict(attachedTo.recordId)

    const saved = stack?.versions.find((version) => {
      return version.generationId === record.id
    })

    if (isNil(saved)) {
      await appendResult({ ...params, attachedTo, stack })
    } else {
      await repairResult({ saved, video: params.video, recordId: attachedTo.recordId })
    }

    return attachedTo
  })
}

/**
 * Drops the media of an edit whose version was deleted.
 * The record and its cost stay, so spend does not change.
 */
export async function discardAttachedGeneration(generationId: string): Promise<void> {
  const initial = await getGeneration(generationId)

  if (isNil(initial?.attachedTo)) {
    return
  }

  await cancelToolsForRecords({ recordIds: [generationId] })

  const discarded = await updateGeneration(generationId, (record) => {
    return { ...record, output: undefined, status: 'cancelled' }
  })

  if (isNil(discarded)) {
    return
  }

  const paths = downloadPaths(generationId)

  await fs.unlink(paths.video).catch(() => {})
  await fs.unlink(paths.preview).catch(() => {})
  await removeThumbsForRefs(videoMediaRefs(generationId))
}
