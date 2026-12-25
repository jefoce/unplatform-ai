import { compact, isEmpty, isNil, uniqBy } from 'lodash-es'

import { type EngineGrade, engineGradeOf, isNeutralGrade } from '../grade/grade'
import type { PixelSize } from '../media/geometry'
import type { EffectId } from './effects'
import { trackClips } from './timeline-math'
import { type EditorClip, type EditorProject, type EditorTrack, FULL_BOX } from './types'

const BACK_PREFIX = 'back:'

/** Clip whose picture this one shows. A copy in the background has none of its own. */
export function pictureId(clipId: string): string {
  if (clipId.startsWith(BACK_PREFIX)) {
    return clipId.slice(BACK_PREFIX.length)
  }

  return clipId
}

/** Three times the blur effect at full strength. A background may be much softer than a clip. */
const BACK_BLUR = 3

/** Colors stay as they are on the clip. Everything that moves or cuts it stays away. */
const COLOR_LINES: readonly string[] = [
  'brightness',
  'contrast',
  'saturation',
  'warmth',
  'lookAmount',
]

function backCopy(project: EditorProject, clip: EditorClip): EditorClip {
  return {
    ...clip,
    id: `${BACK_PREFIX}${clip.id}`,
    trackId: `${BACK_PREFIX}${clip.trackId}`,
    hasAudio: false,
    box: FULL_BOX,
    fit: 'fill',
    opacity: project.backgroundLight,
    motion: [],
    isMoving: false,
    motionBlur: 0,
    mask: null,
    lines: clip.lines.filter((line) => {
      return COLOR_LINES.includes(line.setting)
    }),
    effects: [{ id: 'blur', amount: project.backgroundBlur * BACK_BLUR }],
  }
}

function sameShape(source: PixelSize | null, canvas: PixelSize): boolean {
  if (isNil(source)) {
    return false
  }

  return Math.abs(source.width / source.height / (canvas.width / canvas.height) - 1) < 0.005
}

/** True when the box of a clip and its picture leave no part of the canvas open. */
function fillsCanvas(project: EditorProject, clip: EditorClip): boolean {
  const { x, y, width, height } = clip.box
  const isFilled = clip.fit === 'fill' || sameShape(clip.sourceSize, project.size)

  return isFilled && x <= 0 && y <= 0 && x + width >= 1 && y + height >= 1
}

/** True when nothing behind the clip can ever be seen. A picture may be see-through. */
function coversCanvas(project: EditorProject, clip: EditorClip): boolean {
  const isStill = isEmpty([...clip.motion, ...clip.effects, ...clip.lines])
  const isSolid = clip.opacity === 100 && clip.fadeInFrames + clip.fadeOutFrames === 0
  const isWhole = isNil(clip.mask)

  return clip.kind === 'video' && isStill && isSolid && isWhole && fillsCanvas(project, clip)
}

/**
 * The project with a blurred copy of its content behind everything. The lowest track that shows
 * something is the content, so its copies go on top of the copies of higher tracks.
 */
function withBackdrop(project: EditorProject): EditorProject {
  if (project.backgroundKind === 'color') {
    return project
  }

  const tracks: EditorTrack[] = []
  const clips: EditorClip[] = []

  for (const track of project.tracks) {
    const pictures = trackClips(project, track.id).filter((clip) => {
      return clip.kind === 'video' || clip.kind === 'image'
    })

    const isHidden = pictures.every((clip) => {
      return coversCanvas(project, clip)
    })

    if (!isHidden) {
      tracks.unshift({ ...track, id: `${BACK_PREFIX}${track.id}` })

      clips.push(
        ...pictures.map((clip) => {
          return backCopy(project, clip)
        }),
      )
    }
  }

  return { ...project, tracks: [...tracks, ...project.tracks], clips: [...clips, ...project.clips] }
}

/** Marks of film and lens in a grade, drawn by the effects of the timeline. */
const GRADE_EFFECTS = {
  vignette: 'vignette',
  grain: 'grain',
  halation: 'halation',
  bloom: 'glow',
} as const satisfies Partial<Record<keyof EngineGrade, EffectId>>

function withGradeEffects(clip: EditorClip): EditorClip {
  if (isNil(clip.grade) || isNeutralGrade(clip.grade)) {
    return clip
  }

  const engine = engineGradeOf(clip.grade)

  const marks = compact(
    (Object.keys(GRADE_EFFECTS) as (keyof typeof GRADE_EFFECTS)[]).map((key) => {
      const amount = (engine[key] * engine.strength) / 100

      return amount > 0 && { id: GRADE_EFFECTS[key], amount }
    }),
  )

  // An effect the clip has itself wins, because its slider is the one people see.
  return { ...clip, effects: uniqBy([...clip.effects, ...marks], 'id') }
}

const rendered = new WeakMap<EditorProject, EditorProject>()

/**
 * The project with everything that is drawn as clips of its own. Preview and export both draw
 * this one, so they can not differ. The same project always gives the same result object.
 */
export function renderedProject(project: EditorProject): EditorProject {
  const known = rendered.get(project)

  if (!isNil(known)) {
    return known
  }

  const next = withBackdrop({ ...project, clips: project.clips.map(withGradeEffects) })

  rendered.set(project, next)

  return next
}
