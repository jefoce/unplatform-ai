import 'server-only'

import { statSync } from 'node:fs'

import { isEmpty, isNil } from 'lodash-es'

/**
 * The sidecar name, with the suffix Windows needs to execute it.
 */
export function ffmpegBinaryName(platform: NodeJS.Platform): string {
  if (platform === 'win32') {
    return 'ffmpeg.exe'
  }

  return 'ffmpeg'
}

/**
 * A bundled binary must be a non-empty file, never a CI placeholder.
 */
export function isRunnableFile(value: string): boolean {
  if (isEmpty(value)) {
    return false
  }

  const info = statSync(value, { throwIfNoEntry: false })

  return !isNil(info) && info.isFile() && info.size > 0
}
