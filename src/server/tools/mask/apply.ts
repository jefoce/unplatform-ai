'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolOutput } from '@/core/schemas/tool-record'
import { type MaskApplyToolInput, MaskApplyToolInputSchema } from '@/core/tools/tool-inputs'

import {
  editMaskFileName,
  editRecordDir,
  editVersionFileName,
  editVersionRef,
} from '../../edits/edit-files'
import { syncRecordEditSummary } from '../../edits/record-summary'
import { HttpError } from '../../errors'
import { writeFileAtomic } from '../../fs/atomic-file'
import { resolveMediaRef } from '../../fs/media-ref'
import { readEditStack, saveEditStack } from '../../repos/edit-stacks'
import { loadTool, updateTool } from '../../repos/tools'
import { withLock } from '../../sync/lock'
import { resolveSource, rootVersion, type SourceImage } from '../matting/source'
import {
  applyMaskOps,
  composeRgba,
  encodeMaskPng,
  encodePng,
  readMaskPng,
  readRgb,
  resizeMask,
} from './image'

export interface ApplyMaskToVersionParams {
  recordId: string
  versionId: string | null
  mask: Buffer
}

export interface ApplyMaskVersionResult {
  versionId: string
  file: string
  width: number
  height: number
}

interface AppendVersionParams {
  recordId: string
  version: EditVersion
  root: EditVersion | null
  parentId: string | null
}

interface WriteVersionParams {
  source: SourceImage
  mask: Uint8Array
  width: number
  height: number
}

interface MaskSize {
  width: number
  height: number
}

function appendVersion(params: AppendVersionParams): Promise<void> {
  const { recordId, version, root, parentId } = params

  return withLock(recordId, async () => {
    let base = await readEditStack(recordId)

    if (isNil(base)) {
      if (isNil(root)) {
        throw new Error(`No edit stack for ${recordId}`)
      }

      base = { recordId, coverId: root.id, versions: [root] }
    }

    const next: EditVersion = { ...version, parentId: parentId ?? base.coverId }

    await saveEditStack({
      recordId,
      coverId: next.id,
      versions: [...base.versions, next],
    })
  })
}

async function writeVersion(params: WriteVersionParams): Promise<ApplyMaskVersionResult> {
  const { source, mask, width, height } = params
  const original = await readRgb(source.file)

  if (original.width !== width || original.height !== height) {
    throw new HttpError(400, 'Mask size changed while the editor was open')
  }

  const stack = await readEditStack(source.recordId)
  let root: EditVersion | null = null

  if (isNil(stack)) {
    root = rootVersion(source)
  }

  const versionId = randomUUID()
  const name = editVersionFileName({ versionId, ext: 'png' })
  const maskName = editMaskFileName({ versionId, index: 0, ext: 'png' })
  const dir = editRecordDir(source.recordId)

  const data = await encodePng({
    data: composeRgba({ source: original, mask }),
    width,
    height,
  })

  const maskPng = await encodeMaskPng({ mask, width, height })

  await fs.mkdir(dir, { recursive: true })
  await writeFileAtomic(path.join(dir, name), data)
  await writeFileAtomic(path.join(dir, maskName), maskPng)

  await appendVersion({
    recordId: source.recordId,
    root,
    parentId: source.parentVersionId,
    version: {
      id: versionId,
      parentId: null,
      toolId: 'mask',
      file: editVersionRef({ recordId: source.recordId, name }),
      width,
      height,
      hasAlpha: true,
      masks: [editVersionRef({ recordId: source.recordId, name: maskName })],
      label: 'Mask edit',
      createdAt: new Date().toISOString(),
      status: 'completed',
    },
  })

  await syncRecordEditSummary(source.recordId)

  return {
    versionId,
    file: editVersionRef({ recordId: source.recordId, name }),
    width,
    height,
  }
}

/**
 * Composes a full-resolution mask PNG into a new edit version.
 */
export async function applyMaskToVersion(
  params: ApplyMaskToVersionParams,
): Promise<ApplyMaskVersionResult> {
  const { recordId, versionId, mask } = params

  const source = await resolveSource({
    recordKind: 'image',
    recordId,
    outputId: versionId ?? undefined,
  })

  const decoded = await readMaskPng(mask)

  if (decoded.width !== source.width || decoded.height !== source.height) {
    throw new HttpError(400, 'Mask size does not match the image')
  }

  return writeVersion({
    source,
    mask: new Uint8Array(decoded.data),
    width: decoded.width,
    height: decoded.height,
  })
}

export interface RunMaskApplyParams {
  id: string
}

function primaryOutput(params: ApplyMaskVersionResult): ToolOutput {
  return {
    index: 0,
    kind: 'image',
    file: params.file,
    role: 'primary',
    width: params.width,
    height: params.height,
  }
}

interface LoadMaskParams {
  maskId: string
  size: MaskSize
  inputs: MaskApplyToolInput
}

async function loadMask(params: LoadMaskParams): Promise<Uint8Array> {
  const { maskId, size, inputs } = params
  const resolved = await resolveMediaRef(maskId.split('/'))
  const file = await fs.readFile(resolved.absolutePath)
  const resized = await resizeMask({ mask: file, width: size.width, height: size.height })

  return applyMaskOps({
    mask: resized,
    width: size.width,
    height: size.height,
    isInvert: inputs.invert,
    grow: inputs.grow,
    feather: inputs.feather,
  })
}

function combineMasks(masks: Uint8Array[], length: number): Uint8Array {
  const combined = new Uint8Array(length)

  for (const mask of masks) {
    for (const [index, value] of mask.entries()) {
      combined[index] = Math.max(combined[index] ?? 0, value)
    }
  }

  return combined
}

/**
 * Applies stored mask PNGs to the source image.
 * Mask ids are media refs, and several masks combine by their highest alpha.
 */
export async function runMaskApplyTool(params: RunMaskApplyParams): Promise<ToolOutput[]> {
  const { id } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (record.role !== 'mask_apply') {
    throw new HttpError(400, 'Tool is not a mask apply job')
  }

  const inputs = MaskApplyToolInputSchema.safeParse(record.inputs)

  if (!inputs.success) {
    throw new HttpError(400, 'Invalid mask apply input')
  }

  const source = await resolveSource(record.source)
  const size = { width: source.width, height: source.height }

  const masks = await Promise.all(
    inputs.data.maskIds.map((maskId) => {
      return loadMask({ maskId, size, inputs: inputs.data })
    }),
  )

  const result = await writeVersion({
    source,
    mask: combineMasks(masks, source.width * source.height),
    ...size,
  })

  const outputs = [primaryOutput(result)]

  await updateTool(id, (current) => {
    return { ...current, outputs, progress: 100 }
  })

  return outputs
}
