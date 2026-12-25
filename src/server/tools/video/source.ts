import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { isRecordSource, type ToolSource } from '@/core/schemas/tool-record'

import { HttpError } from '../../errors'
import { resolveMediaRef } from '../../fs/media-ref'
import { readEditStackStrict } from '../../repos/edit-stacks'
import { loadGeneration } from '../../repos/generations'
import { getUpload } from '../../repos/uploads'
import { probeVideo } from './frames'

export interface SourceVideo {
  recordId: string
  file: string
  ref: string
  width: number
  height: number
  durationSec: number
  hasAlpha: boolean
  parentVersionId: string | null
}

interface ResolveVersionParams {
  record: GenerationRecord
  version: EditVersion
}

interface SourceVersion {
  file: string
  ref: string
  width: number
  height: number
  durationSec: number
  hasAlpha: boolean
}

/**
 * Builds the first stack version from the record output.
 * Only a record without any stack needs it.
 */
async function sourceVersionFromFile(file: string): Promise<SourceVersion> {
  const info = await probeVideo(file)

  return {
    file,
    ref: `videos/${path.basename(file)}`,
    width: info.width,
    height: info.height,
    durationSec: info.durationSec,
    hasAlpha: info.hasAlpha,
  }
}

async function resolveVersion(params: ResolveVersionParams): Promise<SourceVideo> {
  const { record, version } = params
  const resolved = await resolveMediaRef(version.file.split('/'))

  return {
    recordId: record.id,
    file: resolved.absolutePath,
    ref: version.file,
    width: version.width,
    height: version.height,
    durationSec: version.durationSec ?? record.output?.durationSec ?? 0,
    hasAlpha: version.hasAlpha,
    parentVersionId: version.id,
  }
}

async function resolveRecordOutput(record: GenerationRecord): Promise<SourceVideo> {
  const output = record.output

  if (isNil(output) || !isNonEmptyString(output.video)) {
    throw new HttpError(404, 'Video file not found')
  }

  const resolved = await resolveMediaRef(['videos', path.basename(output.video)])
  const version = await sourceVersionFromFile(resolved.absolutePath)

  return {
    recordId: record.id,
    file: version.file,
    ref: version.ref,
    width: output.width ?? version.width,
    height: output.height ?? version.height,
    durationSec: output.durationSec ?? version.durationSec,
    hasAlpha: output.hasAlpha ?? version.hasAlpha,
    parentVersionId: null,
  }
}

interface ResolveSourceParams {
  source: ToolSource
  fromVersionId: string | null
}

// A run id is a version toolId, so a selection can name the run that wrote it.
function completedVersion(versions: EditVersion[], versionId: string): EditVersion | undefined {
  return versions.find((entry) => {
    return (entry.id === versionId || entry.toolId === versionId) && entry.status === 'completed'
  })
}

interface RequestedVersionParams {
  generation: GenerationRecord
  stack: EditStack | null
  versionId: string
}

async function resolveRequestedVersion(params: RequestedVersionParams): Promise<SourceVideo> {
  const { generation, stack, versionId } = params
  const version = completedVersion(stack?.versions ?? [], versionId)

  if (isNil(version)) {
    throw new HttpError(400, 'This version no longer exists.')
  }

  return resolveVersion({ record: generation, version })
}

async function resolveCoverVersion(
  generation: GenerationRecord,
  stack: EditStack,
): Promise<SourceVideo | null> {
  const cover = completedVersion(stack.versions, stack.coverId)

  if (isNil(cover)) {
    return null
  }

  return resolveVersion({ record: generation, version: cover })
}

/**
 * Reads an uploaded video as the source, probed once for its media info.
 */
async function resolveUploadVideo(uploadId: string): Promise<SourceVideo> {
  const upload = await getUpload(uploadId)

  if (isNil(upload) || upload.kind !== 'video') {
    throw new HttpError(404, 'Video upload not found')
  }

  const resolved = await resolveMediaRef(['uploads', upload.id])
  const info = await probeVideo(resolved.absolutePath)

  return {
    recordId: '',
    file: resolved.absolutePath,
    ref: resolved.ref,
    width: info.width,
    height: info.height,
    durationSec: info.durationSec,
    hasAlpha: info.hasAlpha,
    parentVersionId: null,
  }
}

/**
 * Reads the selected version, then the stack cover, then the record output.
 * An unknown explicit version fails instead of falling back.
 */
export async function resolveSource(params: ResolveSourceParams): Promise<SourceVideo> {
  const { source, fromVersionId } = params

  if (!isRecordSource(source)) {
    return resolveUploadVideo(source.uploadId)
  }

  if (source.recordKind !== 'video') {
    throw new HttpError(400, 'Video tools work on videos only')
  }

  const generation = await loadGeneration(source.recordId)

  if (isNil(generation)) {
    throw new HttpError(404, 'Record not found')
  }

  const stack = await readEditStackStrict(generation.id)

  // A stale selection without a stack names a version that no longer exists.
  if (!isNil(fromVersionId) && !isNil(stack)) {
    return resolveRequestedVersion({ generation, stack, versionId: fromVersionId })
  }

  if (!isNil(stack)) {
    const cover = await resolveCoverVersion(generation, stack)

    if (!isNil(cover)) {
      return cover
    }
  }

  if (!isNil(source.outputId)) {
    return resolveRequestedVersion({ generation, stack, versionId: source.outputId })
  }

  return resolveRecordOutput(generation)
}
