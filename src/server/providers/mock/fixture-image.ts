import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNonEmptyString } from '@/core/guards'

import type { ImageResultItem } from '../types'

const MEDIA_TYPE_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

/**
 * Reads an image file as a provider result item.
 */
export async function imageFileItem(file: string): Promise<ImageResultItem> {
  const bytes = await fs.readFile(file)

  return {
    b64: bytes.toString('base64'),
    mediaType: MEDIA_TYPE_BY_EXT[path.extname(file).toLowerCase()] ?? 'image/png',
  }
}

/**
 * Returns a real photo from the path in `E2E_MOCK_IMAGE_FIXTURE`.
 * Off outside an E2E run, because the mock normally draws a solid color.
 */
export async function e2eFixtureItem(): Promise<ImageResultItem | null> {
  if (process.env.E2E !== '1') {
    return null
  }

  const file = process.env.E2E_MOCK_IMAGE_FIXTURE?.trim()

  if (!isNonEmptyString(file)) {
    return null
  }

  return imageFileItem(file)
}
