import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'

import { appendEditVersion } from '../../edits/append-version'
import {
  editMaskFileName,
  editRecordDir,
  editVersionFileName,
  editVersionRef,
} from '../../edits/edit-files'
import { writeFileAtomic } from '../../fs/atomic-file'
import { readEditStack } from '../../repos/edit-stacks'
import { getUpload } from '../../repos/uploads'
import { resolveUploadSource, rootVersion } from '../source'

interface WriteVersionFileParams {
  recordId: string
  versionId: string
  bytes: Buffer
  masks: readonly Buffer[]
}

interface WrittenVersion {
  id: string
  file: string
  maskRefs: string[]
}

async function writeVersionFiles(params: WriteVersionFileParams): Promise<WrittenVersion> {
  const { recordId, versionId, bytes, masks } = params
  const dir = editRecordDir(recordId)
  const name = editVersionFileName({ versionId, ext: 'png' })

  await fs.mkdir(dir, { recursive: true })
  await writeFileAtomic(path.join(dir, name), bytes)

  const maskRefs: string[] = []

  for (const [index, mask] of masks.entries()) {
    const maskName = editMaskFileName({ versionId, index, ext: 'png' })

    await writeFileAtomic(path.join(dir, maskName), mask)
    maskRefs.push(editVersionRef({ recordId, name: maskName }))
  }

  return { id: versionId, file: editVersionRef({ recordId, name }), maskRefs }
}

export interface AppendMaskResultParams {
  recordId: string
  uploadId: string
  generationId: string
  sourceVersionId: string | null
  composite: Buffer
  full: Buffer
  masks: readonly Buffer[]
  width?: number
  height?: number
}

export interface AppendedMaskResult {
  versionId: string
  hiddenVersionId: string
  file: string
}

/**
 * Appends the composited result and the hidden full output to the source stack.
 */
export async function appendMaskResultVersion(
  params: AppendMaskResultParams,
): Promise<AppendedMaskResult> {
  const { recordId, uploadId, generationId, composite, full, masks } = params
  const upload = await resolveUploadSource(uploadId)
  const stack = await readEditStack(recordId)
  const uploaded = await getUpload(uploadId)
  const sourceVersionId = params.sourceVersionId ?? uploaded?.refVersionId ?? null
  const width = params.width ?? upload.width
  const height = params.height ?? upload.height

  let root: EditVersion | null = null

  if (isNil(stack)) {
    root = rootVersion({
      recordId,
      file: upload.file,
      ref: upload.ref,
      width,
      height,
      hasAlpha: upload.hasAlpha,
      parentVersionId: null,
    })
  }

  const hidden = await writeVersionFiles({
    recordId,
    versionId: randomUUID(),
    bytes: full,
    masks: [],
  })

  const visible = await writeVersionFiles({
    recordId,
    versionId: randomUUID(),
    bytes: composite,
    masks,
  })

  // Hidden first, so the visible composite stays the stack cover.
  await appendEditVersion({
    recordId,
    root,
    parentId: sourceVersionId,
    version: {
      id: hidden.id,
      parentId: sourceVersionId,
      toolId: 'mask',
      file: hidden.file,
      width: upload.width,
      height: upload.height,
      hasAlpha: upload.hasAlpha,
      generationId,
      label: 'Full model output',
      createdAt: new Date().toISOString(),
      status: 'completed',
      hidden: true,
    },
  })

  await appendEditVersion({
    recordId,
    root: null,
    parentId: sourceVersionId,
    version: {
      id: visible.id,
      parentId: sourceVersionId,
      toolId: 'mask',
      file: visible.file,
      width,
      height,
      hasAlpha: true,
      masks: visible.maskRefs,
      generationId,
      label: TOOL_CATALOG.mask.label,
      createdAt: new Date().toISOString(),
      status: 'completed',
    },
  })

  return {
    versionId: visible.id,
    hiddenVersionId: hidden.id,
    file: visible.file,
  }
}
