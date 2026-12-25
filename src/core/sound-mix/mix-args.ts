import { times } from 'lodash-es'

import { stereoSteps } from '../editor/export-sound'
import { filterNames, seconds } from '../editor/export-text'
import type { SoundMix } from './mix'

/** Codecs an MP4 can carry as they are, so the picture keeps its quality. */
const COPIED_CODECS = new Set(['h264', 'hevc', 'av1', 'vp9'])

export interface MixPart {
  file: string

  /** Where the original starts in the file of the part. */
  startSec: number
}

export interface MixRender {
  source: string
  videoCodec: string | null
  durationSec: number
  parts: MixPart[]
  mix: SoundMix
  outPath: string
}

export interface MixPlan {
  args: string[]
  filters: string[]
}

function pictureArgs(videoCodec: string): string[] {
  if (!COPIED_CODECS.has(videoCodec)) {
    return ['-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p']
  }

  const args = ['-c:v', 'copy']

  // Without this tag Safari and QuickTime do not play it.
  if (videoCodec === 'hevc') {
    args.push('-tag:v', 'hvc1')
  }

  return args
}

function mixGraph(render: MixRender): string {
  const { parts, mix } = render

  const chains = parts.map((_, index) => {
    const steps = [...stereoSteps(false), `volume=${seconds(mix[index] ?? 1)}`]

    return `[${index + 1}:a:0]${steps.join(',')}[p${index}]`
  })

  const labels = times(parts.length, (index) => {
    return `[p${index}]`
  }).join('')

  const isLouder = mix.some((volume) => {
    return volume > 1
  })

  const limit = isLouder ? ',alimiter=limit=0.97:level=0:latency=1' : ''
  const sum = `amix=inputs=${parts.length}:normalize=0:duration=longest${limit}`

  return [...chains, `${labels}${sum}[out]`].join(';')
}

/** One ffmpeg run: the picture of the original with the parts at their new volumes. */
export function mixPlan(render: MixRender): MixPlan {
  const { source, videoCodec, durationSec, parts, outPath } = render
  const graph = mixGraph(render)

  const inputs = parts.flatMap(({ file, startSec }) => {
    return ['-ss', seconds(startSec), '-t', seconds(durationSec), '-i', file]
  })

  const args = [
    ...['-i', source, ...inputs, '-filter_complex', graph, '-map', '[out]'],
    ...['-map', '0:v:0', ...pictureArgs(videoCodec ?? '')],
    ...['-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-y', outPath],
  ]

  return { args, filters: filterNames([graph]) }
}
