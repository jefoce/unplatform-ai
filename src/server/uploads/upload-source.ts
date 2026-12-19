import 'server-only'

import { isNil } from 'lodash-es'

import { HttpError } from '../errors'
import { resolveMediaRef } from '../fs/media-ref'
import { getUpload } from '../repos/uploads'
import { probeFile, type SourceProbe } from '../tools/onnx/source-meta'

export interface UploadSourceImage {
  uploadId: string
  file: string
  ref: string
  width: number
  height: number
  hasAlpha: boolean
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
