import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { isOneOf } from '@/core/guards'
import type { ImageOutput } from '@/core/schemas/image-record'
import { HttpError } from '@/server/errors'
import { copyAtomic } from '@/server/fs/export-files'
import { errorResponse, jsonError, jsonResponse, zodError } from '@/server/http'
import { getImage, imageOutputFile } from '@/server/repos/images'
import { assertLocalRequest, readJsonBody } from '@/server/request-guard'
import { consumeExportPath } from '@/server/services/export-tokens'
import { desktopMode, isDesktopMode } from '@/server/session'

const BodySchema = z.object({
  path: z.string().trim().min(1),
})

const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'] as const

interface ExportParams {
  id: string
  'output-id': string
}

interface ExportRouteContext {
  params: Promise<ExportParams>
}

/**
 * Copies one saved image output to an absolute path the save dialog returned.
 */
export async function POST(request: Request, { params }: ExportRouteContext): Promise<Response> {
  try {
    assertLocalRequest(request)

    if (!desktopMode() || !isDesktopMode()) {
      return jsonError({ status: 404, error: 'Not found' })
    }

    const body = BodySchema.safeParse(await readJsonBody(request))

    if (!body.success) {
      return zodError(body.error)
    }

    const { id, 'output-id': outputId } = await params

    return await exportImage({ id, outputId, target: body.data.path })
  } catch (error) {
    return errorResponse(error)
  }
}

interface ExportImageParams {
  id: string
  outputId: string
  target: string
}

interface ResolveSourceParams {
  id: string
  outputId: string
  targetExt: string
}

interface ExportSource {
  file: string
}

interface JpegAlphaParams {
  targetExt: string
  output: ImageOutput
  hasCoverAlpha: boolean
}

function targetExtension(target: string): string {
  if (!path.isAbsolute(target)) {
    throw new HttpError(400, 'Path must be absolute')
  }

  const ext = path.extname(target).slice(1).toLowerCase()

  if (!isOneOf(IMAGE_EXTENSIONS, ext)) {
    throw new HttpError(400, 'Only image files')
  }

  return ext
}

function refusesJpegAlpha(params: JpegAlphaParams): boolean {
  const { targetExt, output, hasCoverAlpha } = params

  if (targetExt !== 'jpg' && targetExt !== 'jpeg') {
    return false
  }

  if (hasCoverAlpha) {
    return true
  }

  return output.status === 'saved' && (output.hasAlpha ?? false)
}

async function resolveSource(params: ResolveSourceParams): Promise<ExportSource> {
  const { id, outputId, targetExt } = params
  const record = await getImage(id)

  if (!record) {
    throw new HttpError(404, 'Image not found')
  }

  const output = record.outputs.find((item) => {
    return item.id === outputId
  })

  if (!output) {
    throw new HttpError(404, 'Output not found')
  }

  const file = imageOutputFile(output)

  if (isNil(file)) {
    throw new HttpError(404, 'Image is not saved')
  }

  const hasCoverAlpha = record.edits?.hasAlpha ?? false

  if (refusesJpegAlpha({ targetExt, output, hasCoverAlpha })) {
    throw new HttpError(400, 'Images with transparency cannot be saved as JPEG. Use PNG or WebP.')
  }

  const sourceExt = path.extname(file).slice(1).toLowerCase()

  if (targetExt !== sourceExt) {
    throw new HttpError(400, `The file name must end with .${sourceExt}`)
  }

  return { file }
}

async function exportImage(params: ExportImageParams): Promise<Response> {
  const { id, outputId, target } = params
  const targetExt = targetExtension(target)
  const { file } = await resolveSource({ id, outputId, targetExt })

  const existing = await fs.lstat(target).catch(() => {
    return null
  })

  if (existing && !existing.isFile()) {
    throw new HttpError(400, 'Target must be a regular file')
  }

  if (!consumeExportPath(target)) {
    throw new HttpError(403, 'Forbidden')
  }

  await copyAtomic(file, target)

  return jsonResponse({ path: target }, { status: 201 })
}
