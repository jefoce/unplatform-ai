import 'server-only'

import fs from 'node:fs/promises'

import { extWithDot } from '@/core/media/media-kinds'
import type { UploadItem } from '@/core/schemas/upload-item'

import { saveStagedUpload } from '../repos/uploads'
import { hashPathCached, rememberUpload, reuseOrStoreUpload } from './upload-hash'
import { assertSupported, probe } from './upload-probe'

/** `temp` is a finished file in the storage folder. It is moved, or left alone when it is known. */
interface StagedUploadParams {
  temp: string
  originalName: string
}

interface StagedUpload {
  upload: UploadItem

  /** False when the same bytes were there before. That upload belongs to somebody else. */
  isNew: boolean
}

/** Stores a file the app made without reading it into memory. */
export async function createStagedUpload(params: StagedUploadParams): Promise<StagedUpload> {
  const { temp, originalName } = params
  const kind = assertSupported(extWithDot(originalName))
  const { size } = await fs.stat(temp)
  const sha256 = await hashPathCached(temp)

  let isNew = false

  const upload = await reuseOrStoreUpload({
    sha256,
    size,
    store: async () => {
      const meta = await probe(temp, kind)
      const item = await saveStagedUpload({ temp, originalName, sha256, sizeBytes: size, ...meta })

      rememberUpload({ id: item.id, size })
      isNew = true

      return item
    },
  })

  return { upload, isNew }
}
