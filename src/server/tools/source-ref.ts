import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { mimeFromExt } from '@/core/media/media-kinds'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { isVideoToolRole } from '@/core/tools/tool-types'

import { referencePart, type UpaiReference } from '../providers/custom/body'
import { ensureFileRef } from '../providers/custom/custom-endpoint-upload'
import { resolveToolSource } from './source'

interface SourceReferenceParams {
  record: ToolRecord
  endpoint: CustomEndpoint
  signal: AbortSignal
}

/**
 * Uploads the tool source and returns it as input reference slot 1.
 */
export async function sourceReferenceFor(params: SourceReferenceParams): Promise<UpaiReference> {
  const { record, endpoint, signal } = params
  const isVideo = isVideoToolRole(record.role)
  const fromVersionId = record.fromVersionId ?? null
  let file: string

  if (isVideo) {
    const source = await resolveToolSource({ record, fromVersionId, kind: 'video' })

    file = source.file
  } else {
    const source = await resolveToolSource({ record, fromVersionId, kind: 'image' })

    file = source.file
  }

  const bytes = await fs.readFile(file)
  const ext = path.extname(file).replace('.', '').toLowerCase()
  const mime = mimeFromExt(ext) ?? 'application/octet-stream'
  const url = await ensureFileRef({ endpoint, bytes, mime, ext, signal })

  if (isVideo) {
    return referencePart({ id: 'source', kind: 'video', url })
  }

  return referencePart({ id: 'source', kind: 'image', url })
}
