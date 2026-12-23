import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil, isString } from 'lodash-es'

import type { ClipboardKind, ClipboardPrepareBody, ClipboardPrepared } from '@/core/clipboard'
import { downloadFileName } from '@/core/media/file-names'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { HttpError } from '@/server/errors'
import { videoSource } from '@/server/fs/export-files'
import { resolveMediaRef } from '@/server/fs/media-ref'
import { streamFile } from '@/server/fs/range-response'
import { resolveInside } from '@/server/fs/safe-path'
import { removeTempDir } from '@/server/fs/temp-dir'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '@/server/media/sharp'
import { STORAGE_TMP_DIR } from '@/server/paths'
import { readEditStack } from '@/server/repos/edit-stacks'
import { getGeneration } from '@/server/repos/generations'
import { getImage, imageOutputFile } from '@/server/repos/images'

const LINK_FALLBACK_CODES = new Set(['EACCES', 'EINVAL', 'ENOSYS', 'ENOTSUP', 'EPERM', 'EXDEV'])

interface SourceParams {
  file: string
  ext: string
  kind: ClipboardKind
  record: ImageRecord | GenerationRecord
}

interface LinkOrCopyParams {
  source: string
  target: string
}

interface StagePngParams {
  source: SourceParams
  pngFile: string
  filePath: string | null
}

interface StageCopyParams {
  body: ClipboardPrepareBody
  source: SourceParams
  copyId: string
  dir: string
  pngFile: string
  name: string
}

interface StagedPaths {
  filePath: string | null
  pngPath: string | null
  pngUrl: string | null
}

interface ClipboardPngParams {
  copyId: string
  request: Request
}

async function recordForKind(body: ClipboardPrepareBody): Promise<ImageRecord | GenerationRecord> {
  if (body.kind === 'image') {
    const record = await getImage(body.recordId)

    if (isNil(record)) {
      throw new HttpError(404, 'Image record not found')
    }

    return record
  }

  const record = await getGeneration(body.recordId)

  if (isNil(record)) {
    throw new HttpError(404, 'Video record not found')
  }

  return record
}

async function resolveVersionSource(body: ClipboardPrepareBody): Promise<SourceParams> {
  if (isNil(body.versionId)) {
    throw new HttpError(400, 'Version id is required')
  }

  const stack = await readEditStack(body.recordId)

  const version = stack?.versions.find((entry) => {
    return entry.id === body.versionId
  })

  if (isNil(version)) {
    throw new HttpError(404, 'Version not found')
  }

  if (version.status !== 'completed') {
    throw new HttpError(409, 'Version is not ready')
  }

  const resolved = await resolveMediaRef(['edits', body.recordId, body.versionId])

  if (resolved.kind !== body.kind) {
    throw new HttpError(400, 'The version does not match the media kind')
  }

  const record = await recordForKind(body)

  return {
    file: resolved.absolutePath,
    ext: path.extname(resolved.absolutePath).slice(1),
    kind: body.kind,
    record,
  }
}

async function resolveImageSource(body: ClipboardPrepareBody): Promise<SourceParams> {
  const record = await getImage(body.recordId)

  if (isNil(record)) {
    throw new HttpError(404, 'Image record not found')
  }

  if (isNil(body.outputId)) {
    throw new HttpError(400, 'Image output is required')
  }

  const output = record.outputs.find((entry) => {
    return entry.id === body.outputId
  })

  if (isNil(output)) {
    throw new HttpError(404, 'Image output not found')
  }

  const file = imageOutputFile(output)

  if (isNil(file)) {
    throw new HttpError(409, 'Image is not saved')
  }

  return {
    file,
    ext: path.extname(file).slice(1),
    kind: 'image',
    record,
  }
}

async function resolveVideoSource(recordId: string): Promise<SourceParams> {
  const record = await getGeneration(recordId)

  if (isNil(record)) {
    throw new HttpError(404, 'Video record not found')
  }

  if (record.status !== 'completed') {
    throw new HttpError(409, 'Video is not ready')
  }

  const file = await videoSource(record.id)

  if (isNil(file)) {
    throw new HttpError(404, 'Video file not found')
  }

  let ext = path.extname(file).slice(1)

  if (isEmpty(ext)) {
    ext = 'mp4'
  }

  return { file, ext, kind: 'video', record }
}

async function resolveSource(body: ClipboardPrepareBody): Promise<SourceParams> {
  if (!isNil(body.versionId)) {
    return resolveVersionSource(body)
  }

  if (body.kind === 'image') {
    return resolveImageSource(body)
  }

  return resolveVideoSource(body.recordId)
}

function missingFileMessage(kind: ClipboardKind): string {
  if (kind === 'video') {
    return 'Video file not found'
  }

  return 'Image file not found'
}

async function ensureFile(file: string, kind: ClipboardKind): Promise<void> {
  const stats = await fs.stat(file).catch(() => {
    return null
  })

  if (isNil(stats) || !stats.isFile()) {
    throw new HttpError(404, missingFileMessage(kind))
  }
}

async function linkOrCopy(params: LinkOrCopyParams): Promise<void> {
  const { source, target } = params

  try {
    await fs.link(source, target)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code

    if (!isString(code) || !LINK_FALLBACK_CODES.has(code)) {
      throw error
    }

    await fs.copyFile(source, target)
  }
}

async function stagePng(params: StagePngParams): Promise<string> {
  const { source, pngFile, filePath } = params

  if (source.ext.toLowerCase() === 'png') {
    if (isNil(filePath)) {
      await linkOrCopy({ source: source.file, target: pngFile })

      return pngFile
    }

    return filePath
  }

  await sharpQueue.run(() => {
    return sharp(source.file, SHARP_INPUT_OPTIONS).png().toFile(pngFile)
  })

  return pngFile
}

async function stageCopy(params: StageCopyParams): Promise<StagedPaths> {
  const { body, source, copyId, dir, pngFile, name } = params
  let filePath: string | null = null

  if (body.hasFileReference) {
    filePath = path.join(dir, name)
    await linkOrCopy({ source: source.file, target: filePath })
  }

  if (body.kind !== 'image') {
    return { filePath, pngPath: null, pngUrl: null }
  }

  const pngPath = await stagePng({ source, pngFile, filePath })
  let pngUrl: string | null = null

  if (pngPath === pngFile) {
    pngUrl = `/api/clipboard/${copyId}/png`
  }

  return { filePath, pngPath, pngUrl }
}

/**
 * Stages a copy with the download name and a PNG for images.
 */
export async function prepareClipboardCopy(body: ClipboardPrepareBody): Promise<ClipboardPrepared> {
  const source = await resolveSource(body)

  await ensureFile(source.file, source.kind)

  const copyId = randomUUID()
  const dir = path.join(STORAGE_TMP_DIR, `clipboard-${copyId}`)
  const pngFile = path.join(dir, 'image.png')
  const name = downloadFileName({ record: source.record, ext: source.ext })

  await fs.mkdir(STORAGE_TMP_DIR, { recursive: true })
  await fs.mkdir(dir, { mode: 0o700 })

  try {
    const staged = await stageCopy({ body, source, copyId, dir, pngFile, name })

    return { kind: body.kind, name, ...staged }
  } catch (error) {
    await removeTempDir(dir)

    throw error
  }
}

/**
 * Streams the staged PNG bytes for a browser clipboard write.
 */
export async function clipboardPngResponse(params: ClipboardPngParams): Promise<Response> {
  const { copyId, request } = params
  const file = resolveInside(STORAGE_TMP_DIR, path.join(`clipboard-${copyId}`, 'image.png'))

  const stats = await fs.stat(file).catch(() => {
    return null
  })

  if (isNil(stats) || !stats.isFile()) {
    throw new HttpError(404, 'Image not found')
  }

  return streamFile({ absPath: file, request })
}
