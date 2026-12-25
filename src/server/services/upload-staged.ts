import 'server-only'

import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'

import { extWithDot, isImportExt } from '@/core/media/media-kinds'
import type { UploadItem } from '@/core/schemas/upload-item'

import { removeFile } from '../fs/json-file'
import { convertHeicToJpeg } from '../media/heic'
import { saveStagedUpload } from '../repos/uploads'
import { hashFile } from '../storage/hash'
import { matchByHash, rememberUpload, runWithHashLock } from '../uploads/upload-hash'
import { assertSupported, probe } from '../uploads/upload-probe'

interface CreateStagedUploadParams {
  temp: string
  originalName: string

  /** Names the 3D settings, for a clip made in the 3D tab. */
  sceneHash?: string
}

async function storeConvertedHeic(params: CreateStagedUploadParams): Promise<UploadItem> {
  const { temp, originalName } = params
  const converted = await convertHeicToJpeg(temp)
  const sha256 = createHash('sha256').update(converted.bytes).digest('hex')
  const size = converted.bytes.length

  return runWithHashLock(size, async () => {
    const existing = await matchByHash({ sha256, size })

    if (existing) {
      await removeFile(temp)

      return existing
    }

    await fs.writeFile(temp, converted.bytes)

    const item = await saveStagedUpload({
      temp,
      originalName,
      sha256,
      sizeBytes: size,
      storedExt: '.jpg',
      width: converted.width,
      height: converted.height,
    })

    rememberUpload({ id: item.id, size })

    return item
  })
}

/**
 * Hashes and probes a fully-written temp file, then moves it into uploads/.
 */
export async function createStagedUpload(params: CreateStagedUploadParams): Promise<UploadItem> {
  const { temp, originalName, sceneHash } = params
  const ext = extWithDot(originalName)
  const kind = assertSupported(ext)

  if (isImportExt(ext)) {
    return storeConvertedHeic({ temp, originalName })
  }

  const digest = await hashFile(temp)

  return runWithHashLock(digest.size, async () => {
    const existing = await matchByHash({
      sha256: digest.sha256Hex,
      size: digest.size,
      sceneHash,
    })

    if (existing) {
      await removeFile(temp)

      return existing
    }

    const meta = await probe(temp, kind)

    const item = await saveStagedUpload({
      temp,
      originalName,
      sha256: digest.sha256Hex,
      sizeBytes: digest.size,
      sceneHash,
      ...meta,
    })

    rememberUpload({ id: item.id, size: digest.size })

    return item
  })
}
