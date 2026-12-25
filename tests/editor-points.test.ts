import { map, range } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { clearPoints, movePointsAt, pointFrames, removePointsAt } from '@/core/editor/clip-points'
import { buildExportPlan } from '@/core/editor/export-plan'
import { DEFAULT_EXPORT } from '@/core/editor/export-settings'
import { toggleMotionPoint } from '@/core/editor/motion'
import { SETTING_IDS } from '@/core/editor/setting-ids'
import {
  changeSetting,
  clipAt,
  dropDeadLines,
  settingAt,
  toggleSettingPoint,
} from '@/core/editor/setting-points'
import { NEW_TITLE } from '@/core/editor/title-schema'
import { NO_ADJUST } from '@/core/editor/types'

import { FFMPEG_EDITOR_FILTERS } from './helpers/editor-filters'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const FULL = clip({
  look: 'warm',
  adjust: NO_ADJUST,
  title: NEW_TITLE,
  effects: SETTING_IDS.filter((id) => {
    return id.startsWith('effect:')
  }).map((id) => {
    return { id: id.slice('effect:'.length) as 'blur', amount: 50 }
  }),
})

const SOURCE = {
  path: '/in/file',
  hasAudio: false,
  isMono: false,
  size: { width: 1920, height: 1080 },
  matrix: 'auto',
  hasAlpha: false,
}

describe('points of a setting', () => {
  it('work for every setting the panel shows', () => {
    for (const setting of SETTING_IDS) {
      const first = toggleSettingPoint(FULL, { setting, frame: 0 })
      const both = changeSetting(first, { setting, frame: 40, value: 12 })

      expect(settingAt(both, { setting, frame: 40 }), setting).toBe(12)
      expect(settingAt(both, { setting, frame: 0 })).toBe(settingAt(FULL, { setting, frame: 0 }))
      expect(settingAt(clipAt({ ...both }, 40), { setting, frame: 40 })).toBe(12)
    }
  })

  it('leaves one value for the whole clip without points', () => {
    const next = changeSetting(FULL, { setting: 'opacity', frame: 30, value: 40 })

    expect(next.opacity).toBe(40)
    expect(next.lines).toEqual([])
  })

  it('keeps the shown value when the last point goes', () => {
    const one = toggleSettingPoint(FULL, { setting: 'opacity', frame: 10 })
    const low = changeSetting(one, { setting: 'opacity', frame: 10, value: 30 })
    const none = toggleSettingPoint(low, { setting: 'opacity', frame: 10 })

    expect(none).toMatchObject({ opacity: 30, lines: [] })
  })

  it('drops the points of an effect that is taken off', () => {
    const moving = toggleSettingPoint(FULL, { setting: 'effect:blur', frame: 5 })

    expect(dropDeadLines({ ...moving, effects: [] }).lines).toEqual([])
  })

  it('moves, removes and clears all points of one moment together', () => {
    let entry = toggleSettingPoint(FULL, { setting: 'opacity', frame: 10 })

    entry = changeSetting(entry, { setting: 'opacity', frame: 30, value: 0 })
    entry = toggleMotionPoint(entry, 10)
    expect(pointFrames(entry)).toEqual([10, 30])

    const moved = movePointsAt(entry, { frame: 10, toFrame: 99 })

    expect(pointFrames(moved)).toEqual([29, 30])
    expect(moved.motion[0]?.frame).toBe(29)
    expect(pointFrames(removePointsAt(entry, 10))).toEqual([30])
    expect(clearPoints(entry, 30)).toMatchObject({ opacity: 0, lines: [], isMoving: false })
  })
})

describe('points in the export', () => {
  const moving = SETTING_IDS.reduce((current, setting) => {
    const first = changeSetting(toggleSettingPoint(current, { setting, frame: 0 }), {
      setting,
      frame: 0,
      value: 0,
    })

    return changeSetting(first, { setting, frame: 40, value: 80 })
  }, FULL)

  const plan = buildExportPlan({
    project: project([moving]),
    settings: DEFAULT_EXPORT,
    sources: { one: SOURCE },
    cubes: {},
    grades: {},
    masks: {},
    outPath: '/out.mp4',
    dir: '/tmp/job',
  })

  it('needs only filters the shipped ffmpeg has', () => {
    expect(
      plan.filters.filter((name) => {
        return !FFMPEG_EDITOR_FILTERS.includes(name)
      }),
    ).toEqual([])

    expect(plan.filters).toContain('sendcmd')
  })

  it('writes the value of the preview for every frame', () => {
    const file = plan.files.find((entry) => {
      return entry.text.includes(' a ')
    })

    const alphas = [...(file?.text.matchAll(/^(\S+) \S+ a 'val\*(\S+)'/gm) ?? [])].map((match) => {
      return { frame: Math.round(Number(match[1]) * 24 + 0.5), alpha: Number(match[2]) }
    })

    expect(alphas.length).toBeGreaterThan(30)

    for (const { frame, alpha } of alphas) {
      expect(alpha).toBeCloseTo(settingAt(moving, { setting: 'opacity', frame }) / 100, 4)
    }
  })

  it('reads every text file it writes, each by its own filter', () => {
    const graph = plan.args.join(' ')

    for (const place of range(plan.files.length)) {
      expect(graph).toContain(`live-${place}.txt`)
      expect(graph).toContain(`@live${place}=`)
    }

    expect(new Set(map(plan.files, 'path')).size).toBe(plan.files.length)
  })
})
