import 'server-only'

import { randomUUID } from 'node:crypto'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ToolRecord, ToolRecordSource, ToolSource } from '@/core/schemas/tool-record'

import { HttpError } from '../../errors'
import { resolveMediaRef } from '../../fs/media-ref'
import { readEditStack } from '../../repos/edit-stacks'
import { loadGeneration } from '../../repos/generations'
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

function isRecordSource(source: ToolSource): source is ToolRecordSource {
  return 'recordKind' in source
}

/**
 * Builds the first stack version from the record output.
 * Only a record without any stack needs it.
 */
export function rootVersion(source: SourceVideo): EditVersion {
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

async function sourceVersionFromFile(file: string): Promise<SourceVersion> {
  const info = await probeVideo(file)

  return {
    file,
    ref: `downloads/${path.basename(file)}`,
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

  const resolved = await resolveMediaRef(['downloads', path.basename(output.video)])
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

/**
 * Reads the record output or one of its video versions.
 * That file becomes the tool source.
 */
export async function resolveSource(source: ToolSource): Promise<SourceVideo> {
  if (!isRecordSource(source)) {
    throw new HttpError(400, 'Video tools work on history videos only')
  }

  if (source.recordKind !== 'video') {
    throw new HttpError(400, 'Video tools work on videos only')
  }

  const record = await loadGeneration(source.recordId)

  if (isNil(record)) {
    throw new HttpError(404, 'Record not found')
  }

  if (isNil(source.outputId)) {
    return resolveRecordOutput(record)
  }

  const stack = await readEditStack(record.id)

  const version = stack?.versions.find((item) => {
    return item.id === source.outputId
  })

  if (isNil(version)) {
    throw new HttpError(404, 'Video version not found')
  }

  return resolveVersion({ record, version })
}

interface ResolveToolSourceParams {
  record: ToolRecord
  fromVersionId: string | null
}

/**
 * Reads the selected version, then the stack cover, then the record output.
 * An unknown explicit version fails instead of falling back.
 */
export async function resolveToolSource(params: ResolveToolSourceParams): Promise<SourceVideo> {
  const { record, fromVersionId } = params
  const source = record.source

  if (!isRecordSource(source)) {
    throw new HttpError(400, 'Video tools work on history videos only')
  }

  if (source.recordKind !== 'video') {
    throw new HttpError(400, 'Video tools work on videos only')
  }

  const generation = await loadGeneration(source.recordId)

  if (isNil(generation)) {
    throw new HttpError(404, 'Record not found')
  }

  const stack = await readEditStack(generation.id)

  if (!isNil(fromVersionId)) {
    const version = stack?.versions.find((entry) => {
      return entry.id === fromVersionId && entry.status === 'completed'
    })

    if (isNil(version)) {
      throw new HttpError(400, 'This version no longer exists.')
    }

    return resolveVersion({ record: generation, version })
  }

  if (!isNil(stack)) {
    const cover = stack.versions.find((entry) => {
      return entry.id === stack.coverId && entry.status === 'completed'
    })

    if (!isNil(cover)) {
      return resolveVersion({ record: generation, version: cover })
    }
  }

  return resolveSource(source)
}
