import 'server-only'

import fs from 'node:fs/promises'

/** Which file is at a path, to notice later that another one took its place. */
export interface FileStamp {
  ino: number
  size: number
  mtimeMs: number
}

/** Null when there is no file. */
export async function fileStamp(target: string): Promise<FileStamp | null> {
  try {
    const { ino, size, mtimeMs } = await fs.stat(target)

    return { ino, size, mtimeMs }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }

    throw error
  }
}
