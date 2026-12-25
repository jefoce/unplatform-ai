import fs from 'node:fs'
import path from 'node:path'

const PROFILE = path.join(process.cwd(), 'scripts', 'ffmpeg', 'profile-minimal.txt')

function enabled(part: string): string[] {
  const line = new RegExp(`--enable-${part}=(\\S+)`).exec(fs.readFileSync(PROFILE, 'utf8'))

  return line?.[1]?.split(',') ?? []
}

/** What the ffmpeg build that ships with the app can do. */
export const FFMPEG_EDITOR_FILTERS: string[] = enabled('filter')
export const FFMPEG_EDITOR_ENCODERS: string[] = enabled('encoder')
export const FFMPEG_EDITOR_MUXERS: string[] = enabled('muxer')
