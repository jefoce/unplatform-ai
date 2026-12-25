import type { ExportFormat } from './export-settings'

/** What a build of ffmpeg must bring for one file format. */
export interface FormatNeeds {
  encoders: readonly string[]
  muxer: string
}

export const FORMAT_NEEDS = {
  mp4: { encoders: ['libx264', 'aac'], muxer: 'mp4' },
  mov: { encoders: ['prores_ks', 'pcm_s16le'], muxer: 'mov' },
  gif: { encoders: ['gif'], muxer: 'gif' },
  wav: { encoders: ['pcm_s16le', 'pcm_s24le'], muxer: 'wav' },
} as const satisfies Record<ExportFormat, FormatNeeds>

/** Names of a list ffmpeg prints: flags first, then the name, sometimes several with commas. */
export function listedNames(text: string): Set<string> {
  return new Set(
    text.split('\n').flatMap((line) => {
      return line.trim().split(/\s+/)[1]?.split(',') ?? []
    }),
  )
}
