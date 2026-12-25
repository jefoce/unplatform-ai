import { describe, expect, it } from 'vitest'

import {
  DEFAULT_EXPORT,
  encoderArgs,
  EXPORT_FORMATS,
  exportBytes,
  exportProject,
  type ExportSettings,
} from '@/core/editor/export-settings'
import { changeFps } from '@/core/editor/retime'
import { clipEndFrame, projectDurationSec, transitionFrames } from '@/core/editor/timeline-math'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

function withSettings(change: Partial<ExportSettings>): ExportSettings {
  return { ...DEFAULT_EXPORT, ...change }
}

const PROJECT = project([
  clip({ fadeInFrames: 5, volumePoints: [{ frame: 12, gain: 0.5 }] }),
  clip({ id: 'two', startFrame: 40, transition: 'dissolve' }),
  clip({ id: 'three', startFrame: 88 }),
])

describe('export settings', () => {
  it('renders at the size and rate of the file', () => {
    const tall = { ...PROJECT, size: { width: 1080, height: 1920 } }

    expect(exportProject(tall, withSettings({ edge: '720', rate: '60' }))).toMatchObject({
      size: { width: 720, height: 1280 },
      fps: 60,
    })

    expect(exportProject(PROJECT, withSettings({ edge: '2160' })).size.width).toBe(3840)
    expect(exportProject(PROJECT, withSettings({ format: 'gif', gifWidth: '480' })).fps).toBe(12)
    expect(exportProject(PROJECT, DEFAULT_EXPORT)).toMatchObject({ size: PROJECT.size, fps: 24 })
  })

  it('never makes a side larger than the encoder takes', () => {
    const wide = { ...PROJECT, size: { width: 2520, height: 1080 } }
    const { size } = exportProject(wide, withSettings({ edge: '2160' }))

    expect(size.width).toBeLessThanOrEqual(4096)
    expect([size.width % 2, size.height % 2]).toEqual([0, 0])
  })

  it('uses either a quality or a bitrate', () => {
    const high = encoderArgs(DEFAULT_EXPORT).join(' ')
    const fixed = encoderArgs(withSettings({ quality: 'bitrate', videoMbps: 8 })).join(' ')

    expect(high).toContain('-crf 18')
    expect(high).not.toContain('-b:v')
    expect(fixed).toContain('-b:v 8M -maxrate 12M')
    expect(fixed).not.toContain('-crf')
  })

  it('leaves sound options out of a silent file', () => {
    for (const format of EXPORT_FORMATS) {
      const args = encoderArgs(withSettings({ format, hasSound: false }))

      expect(args.includes('-c:a')).toBe(format === 'wav')
    }
  })

  it('tells the size only when it is fixed', () => {
    const seconds = projectDurationSec(PROJECT)

    expect(exportBytes(PROJECT, DEFAULT_EXPORT)).toBeNull()

    expect(exportBytes(PROJECT, withSettings({ quality: 'bitrate', videoMbps: 8 }))).toBeCloseTo(
      ((8_000_000 + 192_000) * seconds) / 8,
      -1,
    )
  })
})

describe('another frame rate', () => {
  it('keeps clips together and transitions alive', () => {
    for (const fps of [8, 12, 25, 30, 60]) {
      const next = changeFps(PROJECT, fps)
      const [first, second, third] = next.clips

      if (!first || !second || !third) {
        throw new Error('a clip is missing')
      }

      expect(transitionFrames(next, second)).toBe(clipEndFrame(first) - second.startFrame)
      expect(clipEndFrame(second)).toBe(third.startFrame)
      expect(projectDurationSec(next)).toBeCloseTo(projectDurationSec(PROJECT), 1)
      expect(first.volumePoints[0]?.frame).toBe(Math.round(fps / 2))
    }
  })
})
