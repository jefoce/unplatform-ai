import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { FULL_OUTPUT_LABEL } from '@/core/edits/edit-stack-types'
import type { MaskFrame } from '@/core/mask/frame'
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
import { resolveUploadSource, rootVersion, type UploadSourceImage } from '../source'
import { modelOutputSize } from './mask-output-size'
import { cropModelOutputToSource } from './source-crop'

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
  fullOutput: Buffer
  masks: readonly Buffer[]
  frame?: MaskFrame
  width?: number
  height?: number
}

interface StoredRawParams {
  fullOutput: Buffer
  frame?: MaskFrame
  width: number
  height: number
}

interface StoredRaw {
  bytes: Buffer
  width: number
  height: number
}

/**
 * The stored raw version is the provider file with the padding cut off. The
 * provider's own file stays in the generation record, not as a version.
 */
async function storedRaw(params: StoredRawParams): Promise<StoredRaw> {
  const { fullOutput, frame, width, height } = params

  if (!isNil(frame) && frame.mode === 'full-frame') {
    const bytes = await cropModelOutputToSource({ bytes: fullOutput, frame })

    return { bytes, width: frame.sourceWidth, height: frame.sourceHeight }
  }

  const size = await modelOutputSize(fullOutput, { width, height })

  return { bytes: fullOutput, width: size.width, height: size.height }
}

export interface AppendedMaskResult {
  versionId: string
  file: string
}

/**
 * Appends the composited result to the source stack.
 */
export async function appendMaskResultVersion(
  params: AppendMaskResultParams,
): Promise<AppendedMaskResult> {
  const { recordId, uploadId, generationId, composite, fullOutput, masks } = params
  const upload = await resolveUploadSource(uploadId)
  const stack = await readEditStack(recordId)
  const uploaded = await getUpload(uploadId)
  const sourceVersionId = params.sourceVersionId ?? uploaded?.refVersionId ?? null
  const width = params.width ?? upload.width
  const height = params.height ?? upload.height

  const raw = await storedRaw({ fullOutput, frame: params.frame, width, height })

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

  const visible = await writeVersionFiles({
    recordId,
    versionId: randomUUID(),
    bytes: composite,
    masks,
  })

  const hidden = await writeVersionFiles({
    recordId,
    versionId: randomUUID(),
    bytes: raw.bytes,
    masks: [],
  })

  await appendEditVersion({
    recordId,
    root,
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

  await appendEditVersion({
    recordId,
    root,
    parentId: visible.id,
    version: {
      id: hidden.id,
      parentId: visible.id,
      toolId: 'mask',
      file: hidden.file,
      width: raw.width,
      height: raw.height,
      hasAlpha: false,
      generationId,
      label: FULL_OUTPUT_LABEL,
      createdAt: new Date().toISOString(),
      status: 'completed',
      hidden: true,
    },
  })

  return {
    versionId: visible.id,
    file: visible.file,
  }
}

export interface AppendMaskFailureParams {
  recordId: string
  uploadId: string
  generationId: string
  sourceVersionId: string | null
  fullOutput: Buffer
  frame?: MaskFrame
  width?: number
  height?: number
  error: string
}

interface FailureTargetParams {
  parent: EditVersion | undefined
  upload: UploadSourceImage
  width: number
  height: number
}

interface FailureTarget {
  file: string
  width: number
  height: number
  hasAlpha: boolean
}

function failureTargetOf(params: FailureTargetParams): FailureTarget {
  const { parent, upload, width, height } = params

  if (isNil(parent)) {
    return { file: upload.ref, width, height, hasAlpha: upload.hasAlpha }
  }

  return {
    file: parent.file,
    width: parent.width,
    height: parent.height,
    hasAlpha: parent.hasAlpha,
  }
}

/**
 * Records a mask edit the composite refused, and keeps the full output.
 * The failed version reuses the version the user edited, so the row renders.
 */
export async function appendMaskFailureVersion(params: AppendMaskFailureParams): Promise<void> {
  const { recordId, uploadId, generationId, fullOutput, error } = params
  const upload = await resolveUploadSource(uploadId)
  const stack = await readEditStack(recordId)
  const uploaded = await getUpload(uploadId)
  const sourceVersionId = params.sourceVersionId ?? uploaded?.refVersionId ?? null
  const width = params.width ?? upload.width
  const height = params.height ?? upload.height

  const parent = stack?.versions.find((version) => {
    return version.id === sourceVersionId
  })

  const target = failureTargetOf({ parent, upload, width, height })
  const raw = await storedRaw({ fullOutput, frame: params.frame, width, height })
  const visibleId = randomUUID()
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

  await appendEditVersion({
    recordId,
    root,
    parentId: sourceVersionId,
    version: {
      id: visibleId,
      parentId: sourceVersionId,
      toolId: 'mask',
      file: target.file,
      width: target.width,
      height: target.height,
      hasAlpha: target.hasAlpha,
      generationId,
      label: TOOL_CATALOG.mask.label,
      createdAt: new Date().toISOString(),
      status: 'failed',
      error,
    },
  })

  const hidden = await writeVersionFiles({
    recordId,
    versionId: randomUUID(),
    bytes: raw.bytes,
    masks: [],
  })

  await appendEditVersion({
    recordId,
    root,
    parentId: visibleId,
    version: {
      id: hidden.id,
      parentId: visibleId,
      toolId: 'mask',
      file: hidden.file,
      width: raw.width,
      height: raw.height,
      hasAlpha: false,
      generationId,
      label: FULL_OUTPUT_LABEL,
      createdAt: new Date().toISOString(),
      status: 'completed',
      hidden: true,
    },
  })
}
