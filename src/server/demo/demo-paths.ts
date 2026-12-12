import 'server-only'

import fs from 'node:fs'
import path from 'node:path'

import { STORAGE_ROOT } from '../paths'

export interface OutputPathParams {
  relative: string
  field: string
}

interface RealPathParams {
  target: string
  field: string
  name: string
}

/**
 * Resolves one output path.
 * It must exist and stay inside STORAGE_ROOT after resolving symlinks.
 */
export function outputPath(params: OutputPathParams): string {
  const { relative, field } = params
  const root = path.resolve(STORAGE_ROOT)
  const resolved = path.resolve(root, relative)

  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error(`[unplatform-ai] DEMO_FIXTURES ${field}: ${relative} leaves STORAGE_ROOT`)
  }

  const real = realPath({ target: resolved, field, name: relative })
  const realRoot = realPath({ target: root, field, name: 'STORAGE_ROOT' })

  if (real !== realRoot && !real.startsWith(`${realRoot}${path.sep}`)) {
    throw new Error(
      `[unplatform-ai] DEMO_FIXTURES ${field}: ${relative} resolves outside STORAGE_ROOT`,
    )
  }

  return real
}

function realPath(params: RealPathParams): string {
  const { target, field, name } = params

  try {
    return fs.realpathSync(target)
  } catch {
    throw new Error(`[unplatform-ai] DEMO_FIXTURES ${field}: ${name} does not exist`)
  }
}
