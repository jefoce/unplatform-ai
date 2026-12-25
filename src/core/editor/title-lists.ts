import { isNil, sumBy, uniqBy } from 'lodash-es'
import { z } from 'zod'

import {
  EDITOR_CLIPS_MAX,
  EDITOR_ID_MAX_CHARS,
  EDITOR_TITLE_FRAMES_MAX,
  EDITOR_TITLE_PICTURES_MAX,
} from './limits'

/**
 * Name of an uploaded title picture, made from what is in it. The webview draws titles,
 * so the export needs no font library and always matches the preview.
 */
const PictureNameSchema = z.string().regex(/^[0-9a-f]{40}$/)

export const TitlePictureReplySchema = z.object({ name: PictureNameSchema })

/** One picture for some frames in a row. `at` is its place in the names of the list. */
const TitleRunSchema = z.object({
  at: z.number().int().min(0),
  frames: z.number().int().min(1),
})

export type TitleRun = z.infer<typeof TitleRunSchema>

const TitleListSchema = z.object({
  clipId: z.string().min(1).max(EDITOR_ID_MAX_CHARS),

  /** First clip frame of the list. */
  fromFrame: z.number().int().min(0),

  /** Every picture once, because a title that repeats a movement shows the same ones again. */
  names: z.array(PictureNameSchema).min(1),
  runs: z.array(TitleRunSchema).min(1),
})

export type TitleList = z.infer<typeof TitleListSchema>

/** Work the titles of one render cause. `pictures` counts the different ones. */
export interface TitleWork {
  pictures: number

  /** Frames of titles that change. Each one becomes a file for ffmpeg. */
  frames: number
}

/** Why a render has too many title pictures, or null. Asked before anything is drawn or written. */
export function titleWorkProblem(work: TitleWork): string | null {
  if (work.pictures > EDITOR_TITLE_PICTURES_MAX || work.frames > EDITOR_TITLE_FRAMES_MAX) {
    return 'The moving titles are too long for one export. Shorten them or use fewer'
  }

  return null
}

function listFrames(list: TitleList): number {
  return sumBy(list.runs, 'frames')
}

/** Why title lists can't be rendered, or null. */
function titleListsProblem(lists: TitleList[]): string | null {
  if (uniqBy(lists, 'clipId').length < lists.length) {
    return 'A title is listed twice'
  }

  const broken = lists.find(({ names, runs }) => {
    return runs.some(({ at }) => {
      return at >= names.length
    })
  })

  if (!isNil(broken)) {
    return 'A title list names a picture it does not have'
  }

  const moving = lists.filter(({ names }) => {
    return names.length > 1
  })

  return titleWorkProblem({
    frames: sumBy(moving, listFrames),
    pictures: sumBy(lists, ({ names }) => {
      return names.length
    }),
  })
}

export const TitleListsSchema = z
  .array(TitleListSchema)
  .max(EDITOR_CLIPS_MAX)
  .default([])
  .superRefine((lists, context) => {
    const message = titleListsProblem(lists)

    if (!isNil(message)) {
      context.addIssue({ code: 'custom', message })
    }
  })
