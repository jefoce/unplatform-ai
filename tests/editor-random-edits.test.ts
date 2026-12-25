import { isNil, map, sample, uniqueId } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { SentProjectSchema } from '@/core/editor/api'
import { duplicateClip, setClipSpeed, splitClip } from '@/core/editor/clip-edits'
import { addClip, moveClip, removeClip, trimClip } from '@/core/editor/edits'
import { moveGroup, pasteClips } from '@/core/editor/group-edits'
import { detachAudio, removePauses } from '@/core/editor/sound-edits'
import {
  clipEndFrame,
  nextOverlap,
  trackClips,
  transitionFrames,
} from '@/core/editor/timeline-math'
import { removeTransition, setTransition } from '@/core/editor/transition-edits'
import type { EditorClip, EditorProject } from '@/core/editor/types'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

/** Small seeded generator, so a failure can be repeated. */
function randomOf(seed: number): () => number {
  let state = seed

  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296

    return state / 4294967296
  }
}

interface ClipSpot {
  entry: EditorProject
  current: EditorClip
  next: EditorClip | null
}

function clipProblem(spot: ClipSpot): string | null {
  const { entry, current, next } = spot
  const usedSec = current.sourceInSec + (current.durationFrames / entry.fps) * current.speed
  const overlaps = transitionFrames(entry, current) + nextOverlap(entry, current)

  if (overlaps > current.durationFrames) {
    return `transitions of ${current.id} are longer than the clip`
  }

  if (!isNil(next) && clipEndFrame(next) < clipEndFrame(current)) {
    return `${next.id} ends before ${current.id}`
  }

  if (usedSec > (current.sourceDurationSec ?? Infinity) + 0.001) {
    return `${current.id} shows ${usedSec} of ${String(current.sourceDurationSec)} s`
  }

  return null
}

/** Everything the preview and the export rely on. */
function problemOf(entry: EditorProject): string | null {
  if (!SentProjectSchema.safeParse(entry).success) {
    return 'the server would refuse this project'
  }

  for (const track of entry.tracks) {
    const clips = trackClips(entry, track.id)

    for (const [index, current] of clips.entries()) {
      const problem = clipProblem({ entry, current, next: clips[index + 1] ?? null })

      if (!isNil(problem)) {
        return problem
      }
    }
  }

  return null
}

/** Points travel with every trim, split and speed change. */
const LINES: EditorClip['lines'] = [
  {
    setting: 'opacity',
    points: [
      { frame: 0, value: 0 },
      { frame: 40, value: 100 },
    ],
  },
]

const PAUSES = [
  { fromSec: 1.2, toSec: 1.9 },
  { fromSec: 3, toSec: 3.8 },
]

type RandomStep = [name: string, project: EditorProject]

type NamedEdit = [name: string, run: () => EditorProject]

interface EditPlace {
  entry: EditorProject
  clipId: string
  trackId: string
  newId: string
  frame: number
  inside: number
}

/** Edits that touch several clips at once. */
function bigEditsAt(place: EditPlace): NamedEdit[] {
  const { entry, clipId, frame } = place

  return [
    [
      'cut',
      () => {
        return removeTransition(entry, clipId)
      },
    ],
    [
      'group',
      () => {
        const ids = map(entry.clips.slice(0, 3), 'id')

        return moveGroup({ project: entry, ids, frames: frame - 200 })
      },
    ],
    [
      'paste',
      () => {
        const clips = entry.clips.slice(0, 2)

        return pasteClips({ project: entry, clips, frame, newId: uniqueId }).project
      },
    ],
    [
      'pauses',
      () => {
        return removePauses({ project: entry, clipId, pauses: PAUSES, newId: uniqueId }).project
      },
    ],
    [
      'detach',
      () => {
        return detachAudio({ project: entry, clipId, newId: uniqueId }) ?? entry
      },
    ],
  ]
}

function editsAt(place: EditPlace, random: () => number): NamedEdit[] {
  const { entry, clipId, trackId, newId, frame, inside } = place

  return [
    [
      'add',
      () => {
        return addClip(
          entry,
          clip({
            id: newId,
            trackId,
            startFrame: frame,
            sourceInSec: 1,
            sourceDurationSec: 6,
            hasAudio: true,
          }),
        )
      },
    ],
    [
      'move',
      () => {
        return moveClip({ project: entry, clipId, trackId, startFrame: frame - 50 })
      },
    ],
    [
      'trim start',
      () => {
        return trimClip({ project: entry, clipId, edge: 'start', frame })
      },
    ],
    [
      'trim end',
      () => {
        return trimClip({ project: entry, clipId, edge: 'end', frame })
      },
    ],
    [
      'trim inside',
      () => {
        return trimClip({ project: entry, clipId, edge: 'end', frame: inside })
      },
    ],
    [
      'split',
      () => {
        return splitClip({ project: entry, clipId, frame: inside, newId })
      },
    ],
    [
      'duplicate',
      () => {
        return duplicateClip(entry, { clipId, newId })
      },
    ],
    ...bigEditsAt(place),
    [
      'speed',
      () => {
        return setClipSpeed(entry, { clipId, speed: 0.1 + random() * 5 })
      },
    ],
    [
      'remove',
      () => {
        return removeClip(entry, { clipId, isRipple: random() < 0.5 })
      },
    ],
    [
      'transition',
      () => {
        return setTransition({ project: entry, clipId, kind: 'whip-left', frames: random() * 60 })
      },
    ],
  ]
}

function randomEdit(entry: EditorProject, random: () => number): RandomStep {
  const picked = entry.clips[Math.floor(random() * entry.clips.length)]
  const frame = Math.floor(random() * 400)
  const newId = `n${Math.floor(random() * 1e9)}`

  if (isNil(picked)) {
    return ['add', addClip(entry, clip({ id: newId, startFrame: frame, sourceDurationSec: 6 }))]
  }

  const clipId = picked.id
  const inside = picked.startFrame + Math.floor(random() * picked.durationFrames)
  const trackId = random() < 0.5 ? 'V1' : 'V2'

  const edits = editsAt({ entry, clipId, trackId, newId, frame, inside }, random)
  const edit = edits[Math.floor(random() * edits.length)]

  if (isNil(edit)) {
    return ['nothing', entry]
  }

  const [name, run] = edit

  return [`${name} ${clipId} at ${frame}/${inside}`, run()]
}

describe('random edits', () => {
  it('never break the timeline', () => {
    const failures: string[] = []

    for (let seed = 1; seed <= 400; seed += 1) {
      const random = randomOf(seed)
      let entry = project([clip({ sourceDurationSec: 6, sourceInSec: 1, lines: LINES })])

      for (let step = 0; step < 60; step += 1) {
        const [name, next] = randomEdit(entry, random)
        const problem = problemOf(next)

        if (!isNil(problem)) {
          failures.push(`${name}: ${problem}`)
          break
        }

        entry = next
      }
    }

    expect([failures.length, sample(failures)]).toEqual([0, undefined])
  })
})
