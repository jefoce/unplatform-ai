import { isEmpty, isNil } from 'lodash-es'

import type { ClipTitle, TitleCue } from './title-schema'

interface CueShift {
  frames: number
  ratio: number
}

/** Captions stay with the words they belong to when a clip is trimmed, split or retimed. */
export function shiftTitle(title: ClipTitle | null, shift: CueShift): ClipTitle | null {
  if (isNil(title) || isEmpty(title.cues)) {
    return title
  }

  const moved = (frame: number): number => {
    return Math.round(frame * shift.ratio) + shift.frames
  }

  const cues = title.cues.map((cue): TitleCue => {
    return {
      frame: moved(cue.frame),
      endFrame: moved(cue.endFrame),
      words: cue.words.map((word) => {
        return { ...word, frame: moved(word.frame) }
      }),
    }
  })

  return { ...title, cues }
}

export function cueAt(title: ClipTitle, frame: number): TitleCue | null {
  return (
    title.cues.find((cue) => {
      return frame >= cue.frame && frame < cue.endFrame
    }) ?? null
  )
}

/** Place of the word being said. The first one until the second starts. */
export function wordAt(cue: TitleCue, frame: number): number {
  const place = cue.words.findLastIndex((word) => {
    return word.frame <= frame
  })

  return Math.max(0, place)
}

export function cueText(cue: TitleCue): string {
  return cue.words
    .map((word) => {
      return word.text
    })
    .join(' ')
}

interface CueEdit {
  index: number
  text: string
}

/** New words for a caption. With another count of words the time is shared evenly. */
export function editCue(title: ClipTitle, edit: CueEdit): ClipTitle {
  const { index } = edit
  const cue = title.cues[index]
  const texts = edit.text.split(/\s+/).filter(Boolean)

  if (isNil(cue)) {
    return title
  }

  if (isEmpty(texts)) {
    return { ...title, cues: title.cues.toSpliced(index, 1) }
  }

  const isSameCount = texts.length === cue.words.length
  const step = (cue.endFrame - cue.frame) / texts.length

  const words = texts.map((text, place) => {
    const known = cue.words[place]

    if (isSameCount && !isNil(known)) {
      return { ...known, text }
    }

    return { text, frame: Math.round(cue.frame + step * place) }
  })

  return { ...title, cues: title.cues.with(index, { ...cue, words }) }
}
