import { isNil, sumBy } from 'lodash-es'

import type { EditorClip, EditorProject } from './types'

const encoder = new TextEncoder()

function jsonBytes(value: unknown): number {
  return encoder.encode(JSON.stringify(value)).length
}

/** Edits make new objects, so a known one never changes its size. */
const known = new WeakMap<object, number>()

function bytesOnce(value: object, measure: () => number): number {
  const bytes = known.get(value) ?? measure()

  known.set(value, bytes)

  return bytes
}

const EMPTY_LIST = jsonBytes([])

/** Captions are counted apart: a drag makes a new clip every time, but keeps its captions. */
function clipBytes(clip: EditorClip): number {
  const { title } = clip

  if (isNil(title)) {
    return jsonBytes(clip)
  }

  const { cues } = title

  const cueBytes = bytesOnce(cues, () => {
    return jsonBytes(cues)
  })

  return jsonBytes({ ...clip, title: { ...title, cues: [] } }) - EMPTY_LIST + cueBytes
}

/** Exact size of a project as it is sent, fast enough to ask on every move of a drag. */
export function projectBytes(project: EditorProject): number {
  const { clips } = project
  const commas = Math.max(0, clips.length - 1)

  const clipSum = sumBy(clips, (clip) => {
    return bytesOnce(clip, () => {
      return clipBytes(clip)
    })
  })

  return jsonBytes({ ...project, clips: [] }) + clipSum + commas
}
