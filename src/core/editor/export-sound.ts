import { isEmpty, isNil } from 'lodash-es'

import { seconds, SEEK_LEAD_SEC } from './export-text'
import { gainExpression } from './gain'
import { soundFades, trackGain, trackOf } from './timeline-math'
import type { EditorClip, EditorProject } from './types'

const AUDIO_RATE = 48_000

/** Volume points are read once per block. 256 samples are 5 ms. */
const GAIN_BLOCK = 256
const TEMPO_MIN = 0.5

/** ffmpeg turns mono into stereo 3 dB quieter. This brings the level back. */
const MONO_GAIN = 1.414214

/** Any sound as 48 kHz stereo at its own level. */
export function stereoSteps(isMono: boolean): string[] {
  const steps = [`aresample=${AUDIO_RATE}`, 'aformat=sample_fmts=fltp:channel_layouts=stereo']

  if (isMono) {
    steps.push(`volume=${MONO_GAIN}`)
  }

  return steps
}

/** The `atempo` filter keeps the pitch, but takes no factor under 0.5. */
export function tempoSteps(speed: number): string[] {
  if (speed === 1) {
    return []
  }

  if (speed < TEMPO_MIN) {
    return [`atempo=${TEMPO_MIN}`, `atempo=${seconds(speed / TEMPO_MIN)}`]
  }

  return [`atempo=${seconds(speed)}`]
}

/** Constant loudness of a clip: its own slider times its track. */
export function staticGain(project: EditorProject, clip: EditorClip): number {
  const track = trackOf(project, clip)

  if (isNil(track)) {
    return 0
  }

  return clip.volume * trackGain(project, track)
}

function gainSteps(project: EditorProject, clip: EditorClip): string[] {
  const { fps } = project
  const line = gainExpression(clip.volumePoints, fps)
  const fades = soundFades(project, clip)
  const gain = staticGain(project, clip)
  const steps: string[] = []

  if (!isNil(line)) {
    steps.push(`asetnsamples=n=${GAIN_BLOCK}`, `volume=volume='${line}':eval=frame`)
  }

  if (gain !== 1) {
    steps.push(`volume=${seconds(gain)}`)
  }

  if (fades.inFrames > 0) {
    steps.push(`afade=t=in:st=0:d=${seconds(fades.inFrames / fps)}:curve=tri`)
  }

  if (fades.outFrames > 0) {
    const from = (clip.durationFrames - fades.outFrames) / fps

    steps.push(`afade=t=out:st=${seconds(from)}:d=${seconds(fades.outFrames / fps)}:curve=tri`)
  }

  return steps
}

interface SoundSource {
  isMono: boolean
}

interface SoundInput {
  clip: EditorClip
  index: number
  source: SoundSource
}

/** One clip as a sound that starts at its place on the timeline. */
export function soundChain(project: EditorProject, input: SoundInput): string {
  const { clip, index, source } = input
  const lead = seconds(Math.min(clip.sourceInSec, SEEK_LEAD_SEC))
  const start = seconds(clip.startFrame / project.fps)

  const steps = [
    ...stereoSteps(source.isMono),
    `atrim=start=${lead}`,
    `asetpts=PTS-${lead}/TB`,
    ...tempoSteps(clip.speed),
    ...gainSteps(project, clip),
    // first_pts=0 fills the gap before the clip with silence.
    `asetpts=PTS+${start}/TB`,
    'aresample=async=1:first_pts=0',
  ]

  return `[${index}:a:0]${steps.join(',')}[a${index}]`
}

interface SoundMix {
  labels: string[]
  isLoud: boolean
}

/** Mixes every sound. The limiter only runs when the sum can get too loud. */
export function mixChain(project: EditorProject, sounds: SoundMix): string | null {
  const { labels, isLoud } = sounds

  if (isEmpty(labels)) {
    return null
  }

  const steps: string[] = []

  if (labels.length > 1) {
    steps.push(`amix=inputs=${labels.length}:normalize=0:duration=longest`)
  }

  if (project.masterVolume !== 1) {
    steps.push(`volume=${seconds(project.masterVolume)}`)
  }

  if (labels.length > 1 || isLoud || project.masterVolume > 1) {
    steps.push('alimiter=limit=0.97:level=0:latency=1')
  }

  if (isEmpty(steps)) {
    steps.push('anull')
  }

  return `${labels.join('')}${steps.join(',')}[aout]`
}
