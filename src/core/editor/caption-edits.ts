import { isEmpty, isNil } from 'lodash-es'

import { addClip, isProjectFull } from './edits'
import { clipEndFrame, trackClips } from './timeline-math'
import { titleHeight } from './title-layout'
import { type ClipTitle, NEW_TITLE, type TitleCue } from './title-schema'
import { addTrack, tracksOf } from './track-edits'
import type { ClipBox, EditorClip, EditorProject } from './types'

/** Letter size against the short side, and where the lower edge of the captions stands. */
const LETTER_SHARE = 0.062
const BOTTOM_WIDE = 0.93

/** Apps for tall videos put their buttons over the lower part. */
const BOTTOM_TALL = 0.78
const WIDTH_SHARE = 0.88

const CAPTION_TITLE: ClipTitle = {
  ...NEW_TITLE,
  text: 'Captions',
  outline: 45,
  shadow: 40,
  wordStyle: 'color',
}

function captionBox(project: EditorProject): ClipBox {
  const { width, height } = project.size
  const letter = LETTER_SHARE * Math.min(width, height)
  const cues: TitleCue[] = [{ frame: 0, endFrame: 1, words: [{ text: '', frame: 0 }] }]
  const share = (letter * titleHeight({ ...CAPTION_TITLE, cues })) / height
  const bottom = width >= height ? BOTTOM_WIDE : BOTTOM_TALL

  return { x: (1 - WIDTH_SHARE) / 2, y: bottom - share, width: WIDTH_SHARE, height: share }
}

interface FreeSpan {
  fromFrame: number
  toFrame: number
}

/** Highest video track without a clip in this span, above every picture that plays there. */
function freeTrack(project: EditorProject, span: FreeSpan): string | null {
  let found: string | null = null

  for (const { id } of tracksOf(project, 'video').toReversed()) {
    const isTaken = trackClips(project, id).some((clip) => {
      return clip.startFrame < span.toFrame && clipEndFrame(clip) > span.fromFrame
    })

    if (isTaken) {
      return found
    }

    found = id
  }

  return found
}

interface AddCaptionsParams {
  project: EditorProject

  /** Frames count from `startFrame`. */
  cues: TitleCue[]
  startFrame: number

  /** A clip with nothing set yet. */
  blank: EditorClip
}

/** All captions as one clip, so one style fits all and they move together. Null without room. */
export function addCaptions(params: AddCaptionsParams): EditorProject | null {
  const { cues, startFrame, blank } = params
  const durationFrames = cues.at(-1)?.endFrame ?? 0
  const span = { fromFrame: startFrame, toFrame: startFrame + durationFrames }
  let { project } = params
  let trackId = freeTrack(project, span)

  if (isEmpty(cues) || isProjectFull(project)) {
    return null
  }

  if (isNil(trackId)) {
    project = addTrack(project, 'video')
    trackId = freeTrack(project, span)
  }

  if (isNil(trackId)) {
    return null
  }

  return addClip(project, {
    ...blank,
    trackId,
    label: 'Captions',
    startFrame,
    durationFrames,
    box: captionBox(project),
    title: { ...CAPTION_TITLE, cues },
  })
}
