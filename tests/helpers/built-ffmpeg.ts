import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { isNonEmptyString } from '@/core/guards'

function hasHeicFilters(bin: string): boolean {
  try {
    const output = execFileSync(bin, ['-hide_banner', '-filters'], {
      encoding: 'utf8',
      timeout: 5_000,
    })

    return output.includes('xstack') && output.includes('crop')
  } catch {
    return false
  }
}

function binariesUnder(root: string): string[] {
  const base = path.join(root, 'unplatform-ai-build', 'ffmpeg')

  if (!fs.existsSync(base)) {
    return []
  }

  const bins: string[] = []

  for (const version of fs.readdirSync(base)) {
    const versionDir = path.join(base, version)

    if (!fs.statSync(versionDir).isDirectory()) {
      continue
    }

    for (const target of fs.readdirSync(versionDir)) {
      const bin = path.join(versionDir, target, `ffmpeg-${target}`)

      if (fs.existsSync(bin)) {
        bins.push(bin)
      }
    }
  }

  return bins
}

/**
 * Finds the ffmpeg built by pnpm ffmpeg:build that has the HEIC filters.
 */
export function findBuiltFfmpeg(): string | null {
  const configured = process.env.FFMPEG_PATH?.trim()

  if (isNonEmptyString(configured) && hasHeicFilters(configured)) {
    return configured
  }

  const roots = [process.env.XDG_CACHE_HOME, path.join(os.homedir(), '.cache')].filter(
    isNonEmptyString,
  )

  for (const root of roots) {
    const match = binariesUnder(root).find(hasHeicFilters)

    if (isNonEmptyString(match)) {
      return match
    }
  }

  return null
}
