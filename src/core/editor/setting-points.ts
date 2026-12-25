import { isEmpty, isNil, sortBy } from 'lodash-es'

import { type SettingId, settingPlace } from './setting-ids'
import { type EditorClip, SETTING_POINTS_MAX, type SettingLine } from './types'
import { type LineClock, lineText, numberText, valueAt } from './value-line'

/** Value of a setting without its points. Null when the clip has no such part. */
function readSetting(clip: EditorClip, id: SettingId): number | null {
  const { part, key } = settingPlace(id)

  switch (part) {
    case 'picture': {
      return clip[key]
    }

    case 'adjust': {
      return clip.adjust[key]
    }

    case 'title': {
      return clip.title?.[key] ?? null
    }

    case 'effect': {
      const effect = clip.effects.find((entry) => {
        return entry.id === key
      })

      return effect?.amount ?? null
    }
  }
}

interface SettingValue {
  setting: SettingId
  value: number
}

function writeEffect(clip: EditorClip, change: SettingValue): EditorClip {
  const effects = clip.effects.map((effect) => {
    if (`effect:${effect.id}` === change.setting) {
      return { ...effect, amount: change.value }
    }

    return effect
  })

  return { ...clip, effects }
}

function writeSetting(clip: EditorClip, change: SettingValue): EditorClip {
  const { part, key } = settingPlace(change.setting)

  switch (part) {
    case 'picture': {
      return { ...clip, [key]: change.value }
    }

    case 'adjust': {
      return { ...clip, adjust: { ...clip.adjust, [key]: change.value } }
    }

    case 'title': {
      if (isNil(clip.title)) {
        return clip
      }

      return { ...clip, title: { ...clip.title, [key]: change.value } }
    }

    case 'effect': {
      return writeEffect(clip, change)
    }
  }
}

function lineOf(clip: EditorClip, id: SettingId): SettingLine | undefined {
  return clip.lines.find((line) => {
    return line.setting === id
  })
}

export interface PointPlace {
  setting: SettingId
  frame: number
}

/** Value at a clip frame, with points. */
export function settingAt(clip: EditorClip, place: PointPlace): number {
  const { setting, frame } = place

  return valueAt(lineOf(clip, setting)?.points ?? [], frame) ?? readSetting(clip, setting) ?? 0
}

/**
 * The clip as it looks at one of its frames. Preview and export both read their settings from
 * here, so nothing behind this function has to know about points.
 */
export function clipAt(clip: EditorClip, frame: number): EditorClip {
  let shown = clip

  for (const { setting, points } of clip.lines) {
    const value = valueAt(points, frame)

    if (!isNil(value)) {
      shown = writeSetting(shown, { setting, value })
    }
  }

  return shown
}

/** The clip with the highest value of every line. The export builds a filter when this needs it. */
export function clipPeak(clip: EditorClip): EditorClip {
  let shown = clip

  for (const { setting, points } of clip.lines) {
    const values = points.map((point) => {
      return point.value
    })

    if (!isEmpty(values)) {
      shown = writeSetting(shown, { setting, value: Math.max(...values) })
    }
  }

  return shown
}

interface SettingClock extends LineClock {
  setting: SettingId
}

/** A setting as an ffmpeg expression over clip seconds. */
export function settingText(clip: EditorClip, at: SettingClock): string {
  const { setting } = at
  const points = lineOf(clip, setting)?.points ?? []

  return lineText(points, at) ?? numberText(readSetting(clip, setting) ?? 0)
}

export function hasLine(clip: EditorClip, id: SettingId): boolean {
  return !isNil(lineOf(clip, id))
}

export function hasPointAt(clip: EditorClip, place: PointPlace): boolean {
  const { setting, frame } = place
  const points = lineOf(clip, setting)?.points ?? []

  return points.some((point) => {
    return point.frame === frame
  })
}

function withLine(clip: EditorClip, line: SettingLine): EditorClip {
  const rest = clip.lines.filter((entry) => {
    return entry.setting !== line.setting
  })

  if (isEmpty(line.points)) {
    return { ...clip, lines: rest }
  }

  return { ...clip, lines: [...rest, { ...line, points: sortBy(line.points, 'frame') }] }
}

export interface SettingChange extends SettingValue {
  frame: number
}

/** Adds a point or replaces the one at the same frame. A full line stays as it is. */
function setSettingPoint(clip: EditorClip, change: SettingChange): EditorClip {
  const { setting, value, frame } = change

  const rest = (lineOf(clip, setting)?.points ?? []).filter((point) => {
    return point.frame !== frame
  })

  if (rest.length >= SETTING_POINTS_MAX) {
    return clip
  }

  return withLine(clip, { setting, points: [...rest, { frame, value }] })
}

/** One value for the whole clip, or a point at this frame once the setting has points. */
export function changeSetting(clip: EditorClip, change: SettingChange): EditorClip {
  if (hasLine(clip, change.setting)) {
    return setSettingPoint(clip, change)
  }

  return writeSetting(clip, change)
}

/** The last point leaves its value behind, so removing it never makes the picture jump. */
function removeSettingPoint(clip: EditorClip, place: PointPlace): EditorClip {
  const { setting, frame } = place
  const value = settingAt(clip, place)

  const points = (lineOf(clip, setting)?.points ?? []).filter((point) => {
    return point.frame !== frame
  })

  const next = withLine(clip, { setting, points })

  if (isEmpty(points)) {
    return writeSetting(next, { setting, value })
  }

  return next
}

/** Adds a point with the value of this moment, or removes the one that is there. */
export function toggleSettingPoint(clip: EditorClip, place: PointPlace): EditorClip {
  const { setting, frame } = place

  if (hasPointAt(clip, place)) {
    return removeSettingPoint(clip, place)
  }

  return setSettingPoint(clip, { setting, frame, value: settingAt(clip, place) })
}

/** Lines of effects and titles that are gone would come back to life with the next one. */
export function dropDeadLines(clip: EditorClip): EditorClip {
  const lines = clip.lines.filter((line) => {
    return !isNil(readSetting(clip, line.setting))
  })

  if (lines.length === clip.lines.length) {
    return clip
  }

  return { ...clip, lines }
}
