import 'server-only'

import { createRequire } from 'node:module'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import { ffmpegBinaryName, isRunnableFile } from './ffmpeg-binary'

let resolvedPath: string | null = null

/**
 * `ffmpeg-static` is dev-only: production ships the sidecar and sets FFMPEG_PATH.
 */
function devFfmpegPath(): string {
  if (process.env.NODE_ENV === 'production') {
    return ''
  }

  try {
    // Turbopack rewrites `require.resolve` calls, so invoke the method indirectly.
    const req = createRequire(import.meta.url)
    const specifier = ['ffmpeg-static', 'package.json'].join('/')
    const pkgPath: string = Reflect.apply(req.resolve, req, [specifier])

    const binary = path.join(path.dirname(pkgPath), ffmpegBinaryName(process.platform))

    if (isRunnableFile(binary)) {
      return binary
    }

    return ''
  } catch {
    return ''
  }
}

export function ffmpegPath(): string {
  if (!isNil(resolvedPath)) {
    return resolvedPath
  }

  const configured = process.env.FFMPEG_PATH?.trim() ?? ''

  if (isEmpty(configured)) {
    resolvedPath = devFfmpegPath()
  } else {
    resolvedPath = configured
  }

  return resolvedPath
}
