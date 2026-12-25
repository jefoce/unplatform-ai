import { isNil, last, range, sumBy } from 'lodash-es'

import type { FrameSpan } from '@/core/editor/export-plan'
import { motionPeak } from '@/core/editor/motion'
import { type TitlePlace, titlePlace } from '@/core/editor/title-layout'
import { type TitleList, type TitleRun, titleWorkProblem } from '@/core/editor/title-lists'
import { titleStateAt } from '@/core/editor/title-state'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { uploadTitlePicture } from '@/lib/api/editor'

import { drawTitle, type TitlePicture } from '../preview/title-picture'

const EDGE_MAX = 4096

/** A title that zooms in is drawn larger, so its letters stay sharp. */
function drawScale(clip: EditorClip, place: TitlePlace): number {
  const { box, bleed } = place
  const longest = Math.max(box.width, box.height) + bleed * 2

  return Math.min(motionPeak(clip), EDGE_MAX / longest)
}

export interface TitleShot {
  picture: TitlePicture

  /** Same key, same picture. */
  key: string
}

/** What has to be drawn for a title at one of its frames. */
export function titleShot(project: EditorProject, clip: EditorClip): (frame: number) => TitleShot {
  const place = titlePlace(project, clip)
  const scale = drawScale(clip, place)
  const base = JSON.stringify([place, scale])

  return (frame) => {
    const state = titleStateAt(clip, { frame, fps: project.fps })

    return { key: base + JSON.stringify(state), picture: { state, place, scale } }
  }
}

/** Names of uploaded pictures. A title that did not change is neither drawn nor sent again. */
const names = new Map<string, string>()

/** Pictures drawn and sent at the same time. More would only wait for each other. */
const UPLOADS = 6

function pngOf(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (isNil(blob)) {
        reject(new Error('Could not draw a title'))
      } else {
        resolve(blob)
      }
    }, 'image/png')
  })
}

async function sendShot(shot: TitleShot, signal: AbortSignal): Promise<string> {
  return uploadTitlePicture(await pngOf(drawTitle(shot.picture)), signal)
}

/** Pictures of one render: what each one shows and the name it got. */
interface RenderPictures {
  shots: Map<string, TitleShot>
  names: Map<string, string>
}

/** Sends what the server does not have yet. The first failure stops the others. */
async function sendShots(pictures: RenderPictures, signal: AbortSignal): Promise<void> {
  const waiting = [...pictures.shots.values()]

  const work = async (): Promise<void> => {
    let shot = waiting.pop()

    while (!isNil(shot)) {
      signal.throwIfAborted()

      const name = names.get(shot.key) ?? (await sendShot(shot, signal))

      names.set(shot.key, name)
      // The shared list may be emptied at any time, for example by a failed preview.
      pictures.names.set(shot.key, name)
      shot = waiting.pop()
    }
  }

  try {
    await Promise.all(range(UPLOADS).map(work))
  } finally {
    waiting.length = 0
  }
}

/** Frames of one title in the order they show. `places` numbers the different pictures. */
interface ClipFrames {
  clipId: string
  fromFrame: number
  places: Map<string, number>
  runs: TitleRun[]
}

/** Looks at this many frames before the page gets a moment for other things. */
const FRAMES_AT_ONCE = 2000

function pause(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

interface SendTitlesParams {
  project: EditorProject
  span: FrameSpan
  signal: AbortSignal
}

interface ClipFramesParams extends SendTitlesParams {
  pictures: RenderPictures
}

/**
 * Goes through the frames of a title once. Only different pictures are kept, because an hour of
 * captions has a hundred thousand frames but few pictures.
 */
async function clipFrames(clip: EditorClip, params: ClipFramesParams): Promise<ClipFrames | null> {
  const { project, span, signal, pictures } = params
  const fromFrame = Math.max(0, span.fromFrame - clip.startFrame)
  const toFrame = Math.min(clip.durationFrames, span.toFrame - clip.startFrame)

  if (clip.kind !== 'title' || toFrame <= fromFrame) {
    return null
  }

  const shotAt = titleShot(project, clip)
  const places = new Map<string, number>()
  const runs: TitleRun[] = []

  for (let frame = fromFrame; frame < toFrame; frame += 1) {
    if (frame > fromFrame && frame % FRAMES_AT_ONCE === 0) {
      await pause()
      signal.throwIfAborted()
    }

    const shot = shotAt(frame)
    const at = places.get(shot.key) ?? places.size
    const run = last(runs)

    places.set(shot.key, at)
    pictures.shots.set(shot.key, shot)

    if (run?.at === at) {
      run.frames += 1
    } else {
      runs.push({ at, frames: 1 })
    }
  }

  return { clipId: clip.id, fromFrame, places, runs }
}

function assertWork(entries: ClipFrames[]): void {
  const moving = entries.filter(({ places }) => {
    return places.size > 1
  })

  const problem = titleWorkProblem({
    pictures: sumBy(entries, 'places.size'),
    frames: sumBy(moving, ({ runs }) => {
      return sumBy(runs, 'frames')
    }),
  })

  if (!isNil(problem)) {
    throw new Error(problem)
  }
}

/** Draws and uploads every title picture a part of the timeline needs. */
export async function sendTitles(params: SendTitlesParams): Promise<TitleList[]> {
  const { project, signal } = params
  const pictures: RenderPictures = { shots: new Map(), names: new Map() }
  const entries: ClipFrames[] = []

  for (const clip of project.clips) {
    const entry = await clipFrames(clip, { ...params, pictures })

    if (!isNil(entry)) {
      entries.push(entry)
      assertWork(entries)
    }
  }

  await sendShots(pictures, signal)

  return entries.map(({ clipId, fromFrame, places, runs }) => {
    const used = [...places.keys()].map((key) => {
      return pictures.names.get(key) ?? ''
    })

    return { clipId, fromFrame, names: used, runs }
  })
}

/** The server keeps pictures for a day. After that they have to be sent again. */
export function forgetTitles(): void {
  names.clear()
}
