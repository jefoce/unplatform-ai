import 'server-only'

import { isEmpty } from 'lodash-es'

import { FFMPEG_TIMEOUTS } from '@/core/constants'
import { FORMAT_NEEDS, listedNames } from '@/core/editor/export-abilities'
import type { ExportFormat } from '@/core/editor/export-settings'

import { HttpError } from '../errors'
import { execFfmpeg } from '../media/ffmpeg'

type AbilityList = 'filters' | 'encoders' | 'muxers'

async function abilities(list: AbilityList): Promise<Set<string>> {
  const { stdout } = await execFfmpeg({
    args: ['-hide_banner', `-${list}`],
    timeoutMs: FFMPEG_TIMEOUTS.probe,
  })

  return listedNames(stdout)
}

async function missingIn(list: AbilityList, needed: readonly string[]): Promise<string[]> {
  const known = await abilities(list)

  return needed.filter((name) => {
    return !known.has(name)
  })
}

interface RenderNeeds {
  filters: string[]
  format: ExportFormat
}

/** Refuses before the render when this ffmpeg build lacks something the file needs. */
export async function assertFfmpegCan(needs: RenderNeeds): Promise<void> {
  const { encoders, muxer } = FORMAT_NEEDS[needs.format]

  const missing = await Promise.all([
    missingIn('filters', needs.filters),
    missingIn('encoders', encoders),
    missingIn('muxers', [muxer]),
  ])

  const names = missing.flat()

  if (!isEmpty(names)) {
    throw new HttpError(
      501,
      `This ffmpeg build can not export ${needs.format.toUpperCase()}: ${names.join(', ')} missing`,
    )
  }
}
