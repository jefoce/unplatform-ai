import 'server-only'

import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import type { UploadItem } from '@/core/schemas/upload-item'

import { convertHeicToJpeg } from '../media/heic'
import { STORAGE_TMP_DIR, tempSuffix } from '../paths'
import { saveFileUpload } from '../repos/uploads'
import { rememberUpload, reuseOrStoreUpload } from './upload-hash'

interface StoreConvertedImageParams {
  bytes: Buffer
  originalName: string
  width: number
  height: number
}

export async function storeConvertedImage(params: StoreConvertedImageParams): Promise<UploadItem> {
  const { bytes, originalName, width, height } = params
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const size = bytes.length

  return reuseOrStoreUpload({
    sha256,
    size,
    store: async () => {
      const item = await saveFileUpload({
        bytes,
        originalName,
        sha256,
        storedExt: '.jpg',
        width,
        height,
      })

      rememberUpload({ id: item.id, size })

      return item
    },
  })
}

interface ImportHeicParams {
  source: string
  originalName: string
}

export async function importHeicFile(params: ImportHeicParams): Promise<UploadItem> {
  const { source, originalName } = params
  const converted = await convertHeicToJpeg(source)

  return storeConvertedImage({
    bytes: converted.bytes,
    originalName,
    width: converted.width,
    height: converted.height,
  })
}

interface ImportHeicBytesParams {
  bytes: Uint8Array
  originalName: string
  ext: string
}

export async function importHeicBytes(params: ImportHeicBytesParams): Promise<UploadItem> {
  const { bytes, originalName, ext } = params
  const temp = path.join(STORAGE_TMP_DIR, `upload-heic${tempSuffix()}${ext}`)

  await fs.mkdir(STORAGE_TMP_DIR, { recursive: true, mode: 0o700 })
  await fs.writeFile(temp, bytes, { mode: 0o600 })

  try {
    return await importHeicFile({ source: temp, originalName })
  } finally {
    await fs.unlink(temp).catch(() => {})
  }
}
