import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

const source = fs.readFileSync('scripts/engines-smoke.mjs', 'utf8')

describe('engines smoke ffmpeg', () => {
  it('defaults to the app ffmpeg binary', () => {
    expect(source).toContain('appFfmpegPath()')
    expect(source).toContain('src-tauri')
    expect(source).toContain('unplatform-ai-ffmpeg-')
  })

  it('names the build command when the binary is not runnable', () => {
    expect(source).toContain('pnpm ffmpeg:build')
  })

  it('does not look up the host ffmpeg', () => {
    expect(source).not.toMatch(/\bwhich ffmpeg\b/)
    expect(source).not.toContain('/usr/bin/ffmpeg')
    expect(source).not.toContain('/opt/homebrew/bin/ffmpeg')
  })
})
