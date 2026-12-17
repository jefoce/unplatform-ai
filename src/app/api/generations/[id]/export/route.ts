import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { ExportEntry } from '@/core/api/export'
import { HttpError } from '@/server/errors'
import { copyAtomic, copyExclusive, copyUnique, videoSource } from '@/server/fs/export-files'
import { errorResponse, type IdRouteContext } from '@/server/http'
import { getGeneration } from '@/server/repos/generations'
import { assertLocalRequest } from '@/server/request-guard'
import { runExportOne } from '@/server/services/export-service'
import { consumeExportFolder, consumeExportPath } from '@/server/services/export-tokens'

const BodySchema = z.object({
  path: z.string().trim().min(1),
})

/**
 * Copies a finished video to a user-chosen absolute path.
 */
export async function POST(request: Request, { params }: IdRouteContext): Promise<Response> {
  try {
    assertLocalRequest(request)

    const { id } = await params

    return await runExportOne({
      request,
      schema: BodySchema,
      exportEntry: (body) => {
        return exportVideo({ id, target: body.path })
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
}

interface ExportVideoParams {
  id: string
  target: string
}

async function exportVideo(params: ExportVideoParams): Promise<ExportEntry | null> {
  const { id, target } = params

  if (!path.isAbsolute(target)) {
    throw new HttpError(400, 'Path must be absolute')
  }

  if (path.extname(target).toLowerCase() !== '.mp4') {
    throw new HttpError(400, 'Only .mp4 files')
  }

  const record = await getGeneration(id)

  if (!record) {
    throw new HttpError(404, 'Video not found')
  }

  const source = await videoSource(record.id)

  if (isNil(source)) {
    throw new HttpError(404, 'Video not found')
  }

  const existing = await fs.lstat(target).catch(() => {
    return null
  })

  if (existing && !existing.isFile()) {
    throw new HttpError(400, 'Target must be a regular file')
  }

  return await copyVideo({ source, target })
}

interface CopyVideoParams {
  source: string
  target: string
}

async function copyVideo(params: CopyVideoParams): Promise<ExportEntry | null> {
  const { source, target } = params

  if (consumeExportPath(target)) {
    await copyAtomic(source, target)

    return { saved: target }
  }

  const dir = path.dirname(target)

  if (!consumeExportFolder(dir)) {
    return null
  }

  if (await copyExclusive(source, target)) {
    return { saved: target }
  }

  const result = await copyUnique({
    source,
    dir,
    base: path.basename(target, path.extname(target)),
    ext: path.extname(target).slice(1),
  })

  if (result.isDuplicate) {
    return { duplicate: result.path }
  }

  return { saved: result.path }
}
