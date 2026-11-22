import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { HttpError } from '../errors'
import { isUuid } from '../fs/media-ref'
import { STORAGE_ROOT } from '../paths'

const MASKS_DIR = path.join(STORAGE_ROOT, 'masks')

const PNG_PREFIX = 'data:image/png;base64,'

/**
 * Pixels of one PNG data URL, without touching storage.
 */
export function pngDataUrlToBuffer(dataUrl: string): Buffer {
  return Buffer.from(dataUrl.slice(PNG_PREFIX.length), 'base64')
}

function maskPath(id: string): string {
  if (!isUuid(id)) {
    throw new HttpError(400, 'Invalid mask id')
  }

  return path.join(MASKS_DIR, `${id}.png`)
}

/**
 * Writes one mask data URL and returns the id of the stored file.
 */
export async function writeMaskPng(dataUrl: string): Promise<string> {
  const id = randomUUID()
  const bytes = pngDataUrlToBuffer(dataUrl)

  await fs.mkdir(MASKS_DIR, { recursive: true, mode: 0o700 })
  await fs.writeFile(maskPath(id), bytes, { mode: 0o600 })

  return id
}

/**
 * Reads a stored mask, or null when the file is gone.
 */
export async function readMaskPng(id: string): Promise<Buffer | null> {
  const file = maskPath(id)

  try {
    return await fs.readFile(file)
  } catch {
    return null
  }
}

export async function removeMaskPng(id: string): Promise<void> {
  await fs.rm(maskPath(id), { force: true })
}
