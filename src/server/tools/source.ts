import 'server-only'

import { randomUUID } from 'node:crypto'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { ImageOutput, ImageSavedOutput } from '@/core/schemas/image-record'
import { type MediaRef, refVersionId } from '@/core/schemas/reference'
import { isRecordSource, type ToolRecord, type ToolSource } from '@/core/schemas/tool-record'

import { HttpError } from '../errors'
import { resolveMediaRef } from '../fs/media-ref'
import { readEditStack } from '../repos/edit-stacks'
import { imageOutputFile, loadImage } from '../repos/images'
import { getUpload } from '../repos/uploads'
import { probeFile, type SourceProbe } from './onnx/source-meta'
import { resolveSource as resolveVideoSource, type SourceVideo } from './video/source'

export interface SourceImage {
  recordId: string
  file: string
  ref: string
  width: number
  height: number
  hasAlpha: boolean
  parentVersionId: string | null
}

export interface UploadSourceImage {
  uploadId: string
  file: string
  ref: string
  width: number
  height: number
  hasAlpha: boolean
}

interface SavedOutputParams {
  outputs: ImageOutput[]
  outputId: string | undefined
}

function findSavedOutput(params: SavedOutputParams): ImageSavedOutput {
  const { outputs, outputId } = params

  const saved = outputs.filter((output): output is ImageSavedOutput => {
    return output.status === 'saved'
  })

  let found: ImageSavedOutput | undefined

  if (isNil(outputId)) {
    found = saved[0]
  } else {
    found = saved.find((output) => {
      return output.id === outputId
    })
  }

  if (isNil(found)) {
    throw new HttpError(404, 'Saved image not found')
  }

  return found
}

function resolveVersion(
  outputId: string | undefined,
  versions: EditVersion[],
): EditVersion | undefined {
  if (isNil(outputId)) {
    return undefined
  }

  return versions.find((entry) => {
    return entry.id === outputId && entry.status === 'completed'
  })
}

function coverVersion(stack: EditStack | null): EditVersion | null {
  if (isNil(stack?.coverId)) {
    return null
  }

  return (
    stack.versions.find((entry) => {
      return entry.id === stack.coverId && entry.status === 'completed'
    }) ?? null
  )
}

function sourceVersionOf(
  outputId: string | undefined,
  stack: EditStack | null,
): EditVersion | null {
  const version = resolveVersion(outputId, stack?.versions ?? [])

  if (!isNil(version)) {
    return version
  }

  return coverVersion(stack)
}

/**
 * Resolves the saved output, or an edit version when its id is selected.
 * The action names the tool in rejection messages.
 */
export async function resolveSource(
  source: ToolSource,
  action = 'Remove background',
): Promise<SourceImage> {
  if (!isRecordSource(source)) {
    const upload = await resolveUploadSource(source.uploadId, { action })

    // Upload sources are read only, so they carry no record id.
    return { ...upload, recordId: '', parentVersionId: null }
  }

  if (source.recordKind !== 'image') {
    throw new HttpError(400, `${action} works on images only`)
  }

  const record = await loadImage(source.recordId)

  if (isNil(record)) {
    throw new HttpError(404, 'Record not found')
  }

  const stack = await readEditStack(record.id)

  // A stale or output-only id still names the image the card shows: the cover.
  const version = sourceVersionOf(source.outputId, stack)

  if (!isNil(version)) {
    return versionSource(record.id, version)
  }

  const output = findSavedOutput({ outputs: record.outputs, outputId: source.outputId })
  const file = imageOutputFile(output)

  if (isNil(file)) {
    throw new HttpError(404, 'Saved image file not found')
  }

  return {
    recordId: record.id,
    file,
    ref: `images/${path.basename(output.file)}`,
    width: output.width,
    height: output.height,
    hasAlpha: output.hasAlpha ?? false,
    parentVersionId: null,
  }
}

interface ResolveToolSourceParams {
  record: Pick<ToolRecord, 'source'>
  fromVersionId: string | null
  kind: 'image'
  action?: string
  probe?: SourceProbe
}

interface ResolveVideoToolSourceParams {
  record: Pick<ToolRecord, 'source'>
  fromVersionId: string | null
  kind: 'video'
}

async function versionSource(recordId: string, version: EditVersion): Promise<SourceImage> {
  const resolved = await resolveMediaRef(version.file.split('/'))

  return {
    recordId,
    file: resolved.absolutePath,
    ref: resolved.ref,
    width: version.width,
    height: version.height,
    hasAlpha: version.hasAlpha,
    parentVersionId: version.id,
  }
}

/**
 * Reads the version the tool runs on: the explicit selection, then the cover.
 * Without a stack it falls back to the saved output behind `source.outputId`.
 */
export async function resolveToolSource(params: ResolveVideoToolSourceParams): Promise<SourceVideo>

export async function resolveToolSource(params: ResolveToolSourceParams): Promise<SourceImage>

export async function resolveToolSource(
  params: ResolveToolSourceParams | ResolveVideoToolSourceParams,
): Promise<SourceImage | SourceVideo> {
  const { record, fromVersionId } = params

  if (params.kind === 'video') {
    return resolveVideoSource({ source: record.source, fromVersionId })
  }

  const { action = 'Remove background', probe } = params
  const source = record.source

  if (!isRecordSource(source)) {
    const upload = await resolveUploadSource(source.uploadId, { action, probe })

    return { ...upload, recordId: '', parentVersionId: null }
  }

  if (source.recordKind !== 'image') {
    throw new HttpError(400, `${action} works on images only`)
  }

  const stack = await readEditStack(source.recordId)

  // A run id is a version toolId, so a selection can name the run that wrote it.
  if (!isNil(fromVersionId) && !isNil(stack)) {
    const version = stack.versions.find((entry) => {
      const isSelected = entry.id === fromVersionId || entry.toolId === fromVersionId

      return isSelected && entry.status === 'completed'
    })

    if (isNil(version)) {
      throw new HttpError(400, 'This version no longer exists.')
    }

    return versionSource(source.recordId, version)
  }

  if (!isNil(stack)) {
    const cover = stack.versions.find((entry) => {
      return entry.id === stack.coverId && entry.status === 'completed'
    })

    if (!isNil(cover)) {
      return versionSource(source.recordId, cover)
    }
  }

  return resolveSource(source, action)
}

/**
 * Resolves one record reference to its pinned version, or the cover without one.
 * Mask refs and newer refs share this accessor.
 */
export interface ResolveRefVersionParams {
  ref: MediaRef
  kind: 'image' | 'video'
  action?: string
  outputId?: string
}

export async function resolveRefVersion(
  params: ResolveRefVersionParams,
): Promise<SourceImage | SourceVideo> {
  const { ref, kind, outputId } = params
  const versionId = refVersionId({ versionId: ref.versionId, refVersionId: ref.refVersionId })

  if (kind === 'video') {
    return resolveVideoSource({
      source: { recordKind: 'video', recordId: ref.id },
      fromVersionId: versionId,
    })
  }

  return resolveToolSource({
    record: { source: { recordKind: 'image', recordId: ref.id, outputId } },
    fromVersionId: versionId,
    kind: 'image',
    action: params.action,
  })
}

interface ResolveUploadOptions {
  action?: string
  probe?: SourceProbe
}

/**
 * Resolves one stored upload as an image source for the mask editor.
 */
export async function resolveUploadSource(
  uploadId: string,
  options?: ResolveUploadOptions,
): Promise<UploadSourceImage> {
  const { action = 'Mask', probe } = options ?? {}
  const upload = await getUpload(uploadId)

  if (isNil(upload) || upload.kind !== 'image') {
    throw new HttpError(404, `${action} upload not found`)
  }

  const resolved = await resolveMediaRef(['uploads', upload.id])

  const metadata = await probeFile(resolved.absolutePath, probe)

  return {
    uploadId: upload.id,
    file: resolved.absolutePath,
    ref: resolved.ref,
    width: metadata.width ?? upload.width ?? 1,
    height: metadata.height ?? upload.height ?? 1,
    hasAlpha: metadata.hasAlpha ?? false,
  }
}

export interface RootSource extends SourceImage {
  durationSec?: number
}

export function rootVersion(source: RootSource): EditVersion {
  return {
    id: randomUUID(),
    parentId: null,
    toolId: 'original',
    file: source.ref,
    width: source.width,
    height: source.height,
    hasAlpha: source.hasAlpha,
    durationSec: source.durationSec,
    label: 'Original',
    createdAt: new Date().toISOString(),
    status: 'completed',
  }
}
