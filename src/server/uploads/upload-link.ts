import 'server-only'

import fs from 'node:fs/promises'

import type { LinkMode } from '@/core/schemas/upload-item'

/**
 * Symlink first, then hard link, then copy. Windows often denies symlinks.
 */
export async function linkOrCopy(target: string, media: string): Promise<LinkMode> {
  try {
    await fs.symlink(target, media, 'file')

    return 'symlink'
  } catch {
    // EPERM without Developer Mode or EXDEV across volumes.
  }

  try {
    await fs.link(target, media)

    return 'hardlink'
  } catch {
    await fs.copyFile(target, media)

    return 'copy'
  }
}
