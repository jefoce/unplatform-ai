import { isEmpty, isNil, last, sortBy } from 'lodash-es'
import { toast } from 'sonner'

import { AUTO_SHAPES, CANVAS_SIZES } from '@/core/editor/canvas-sizes'
import { addClip, isProjectFull, trackKindFor } from '@/core/editor/edits'
import { EDITOR_CLIPS_MAX } from '@/core/editor/limits'
import { clipPeak } from '@/core/editor/setting-points'
import { clipEndFrame, findClip, trackClips } from '@/core/editor/timeline-math'
import { NEW_TITLE } from '@/core/editor/title-schema'
import { applyTitleStyle, type TitleStyle } from '@/core/editor/title-styles'
import {
  type EditorClip,
  type EditorClipKind,
  type EditorProject,
  EditorProjectSchema,
  type EditorTrack,
  FULL_BOX,
  NEW_MOTION_BLUR,
  NO_ADJUST,
} from '@/core/editor/types'
import type { PixelSize } from '@/core/media/geometry'
import type { UploadItem } from '@/core/schemas/upload-item'

import { useEditorStore } from './editor-store'
import { playheadSec } from './playback-store'
import { titleRatio } from './title/title-text'
import { type UngradedSource, ungradedSource } from './ungraded-source'

const STILL_SEC = 4
const TITLE_HEIGHT = 0.16
const DEFAULT_FPS = 30

export function newId(): string {
  return crypto.randomUUID()
}

export function emptyProject(): EditorProject {
  return EditorProjectSchema.parse({
    id: newId(),
    name: 'Untitled',
    size: CANVAS_SIZES['16:9'],
    fps: DEFAULT_FPS,
    tracks: ['V1', 'V2', 'V3', 'A1', 'A2', 'A3'].map((id) => {
      const isVideo = id.startsWith('V')
      const kind = isVideo ? 'video' : 'audio'

      return { id, kind }
    }),
    clips: [],
  })
}

const CLIP_DEFAULTS: Omit<EditorClip, 'id' | 'trackId' | 'kind' | 'durationFrames'> = {
  label: '',
  sourceRef: '',
  startFrame: 0,
  sourceInSec: 0,
  sourceDurationSec: null,
  sourceSize: null,
  hasAudio: false,
  speed: 1,
  volume: 1,
  volumePoints: [],
  fadeInFrames: 0,
  fadeOutFrames: 0,
  transition: 'dissolve',
  box: FULL_BOX,
  fit: 'fit',
  opacity: 100,
  motion: [],
  isMoving: false,
  motionBlur: NEW_MOTION_BLUR,
  lines: [],
  beats: [],
  grade: null,
  gradeVersionId: null,
  mask: null,
  look: 'none',
  lookAmount: 100,
  adjust: NO_ADJUST,
  effects: [],
  title: null,
}

/** Canvas shape closest to the first picture, so nobody starts with bars. */
function closestCanvas(size: PixelSize): PixelSize {
  const ratio = Math.log(size.width / size.height)

  const [closest = '16:9'] = sortBy(AUTO_SHAPES, (shape) => {
    const canvas = CANVAS_SIZES[shape]

    return Math.abs(Math.log(canvas.width / canvas.height) - ratio)
  })

  return CANVAS_SIZES[closest]
}

export interface AddPlace {
  trackId?: string
  frame?: number

  /** Project the item was sent to. Another one may be open when its file is ready. */
  projectId?: string
}

/** The item has no place to go, because the person has opened another project meanwhile. */
export class ProjectChangedError extends Error {
  constructor() {
    super('Another project is open now, so this was not added')
  }
}

/** Id of the open project, to remember before slow work. */
export function openProjectId(): string | undefined {
  return useEditorStore.getState().project?.id
}

function endOfTrack(project: EditorProject, trackId: string): number {
  const end = last(trackClips(project, trackId))

  if (isNil(end)) {
    return 0
  }

  return clipEndFrame(end)
}

/** Pictures line up on the first track. Sound starts at the playhead. */
function defaultPlace(project: EditorProject, clip: EditorClip): number {
  if (clip.kind === 'audio' || clip.kind === 'title') {
    return Math.round(playheadSec() * project.fps)
  }

  return endOfTrack(project, clip.trackId)
}

/** Titles belong over the picture: the highest track in use, but never the lowest one. */
function titleTrack(project: EditorProject, tracks: EditorTrack[]): EditorTrack | undefined {
  const highest = tracks.findLastIndex((track) => {
    return !isEmpty(trackClips(project, track.id))
  })

  return tracks[Math.max(1, highest)] ?? tracks.at(-1)
}

function insert(clip: EditorClip, place: AddPlace): void {
  const { project: current, edit, select } = useEditorStore.getState()

  if (isNil(current) || isProjectFull(current)) {
    toast.error(`A project holds up to ${EDITOR_CLIPS_MAX} clips`)

    return
  }

  edit((project) => {
    const kind = trackKindFor(clip.kind)

    const tracks = project.tracks.filter((track) => {
      return track.kind === kind
    })

    const wanted = tracks.find((track) => {
      return track.id === place.trackId
    })

    const [bottom] = tracks
    let fallback = bottom

    if (clip.kind === 'title') {
      fallback = titleTrack(project, tracks)
    }

    const trackId = (wanted ?? fallback)?.id ?? kind
    const placed = { ...clip, trackId }
    const startFrame = place.frame ?? defaultPlace(project, placed)
    let { size } = project

    if (isEmpty(project.clips) && !isNil(clip.sourceSize)) {
      size = closestCanvas(clip.sourceSize)
    }

    return addClip({ ...project, size }, { ...placed, startFrame })
  })

  // Refused when the project would get too long.
  if (!isNil(findClip(useEditorStore.getState().project ?? current, clip.id))) {
    select(clip.id)
  }
}

interface UploadClipParams {
  upload: UploadItem
  source: UngradedSource
  fps: number
}

/** The whole file as a clip. A picture without a length gets a few seconds. */
function uploadClip(params: UploadClipParams): EditorClip {
  const { upload, source, fps } = params
  const { ref, info } = source
  const { grade, gradeVersionId } = source.copy
  const isStill = upload.kind === 'image'
  const sourceDurationSec = isStill ? null : info.durationSec
  const lengthSec = sourceDurationSec ?? STILL_SEC
  const kind = upload.kind === 'unknown' ? 'video' : upload.kind
  let sourceSize: PixelSize | null = null

  if (!isNil(info.width) && !isNil(info.height) && kind !== 'audio') {
    sourceSize = { width: info.width, height: info.height }
  }

  return {
    ...CLIP_DEFAULTS,
    grade,
    gradeVersionId,
    id: newId(),
    trackId: '',
    kind,
    label: upload.originalName,
    sourceRef: ref,
    durationFrames: Math.max(1, Math.floor(lengthSec * fps)),
    sourceDurationSec,
    sourceSize,
    hasAudio: info.hasAudio,
  }
}

export async function addUpload(upload: UploadItem, place: AddPlace = {}): Promise<void> {
  const projectId = place.projectId ?? openProjectId()
  const source = await ungradedSource(`uploads/${upload.id}`)
  const { project } = useEditorStore.getState()

  if (isNil(project)) {
    throw new Error('No project is open')
  }

  if (!isNil(projectId) && project.id !== projectId) {
    throw new ProjectChangedError()
  }

  insert(uploadClip({ upload, source, fps: project.fps }), place)
}

/** Box around a title. Its height is the text size, its width follows the text. */
export function titleBox(project: EditorProject, clip: EditorClip): EditorClip {
  const { title } = clipPeak(clip)

  // Captions fill the box they have.
  if (isNil(title) || !isEmpty(title.cues)) {
    return clip
  }

  const { box } = clip
  const canvasRatio = project.size.width / project.size.height
  const width = (box.height * titleRatio(title)) / canvasRatio

  return { ...clip, box: { ...box, width, x: box.x + (box.width - width) / 2 } }
}

/** A clip with nothing set yet. */
export function emptyClip(kind: EditorClipKind): EditorClip {
  return { ...CLIP_DEFAULTS, id: newId(), trackId: '', kind, durationFrames: 1 }
}

/** New title at the playhead. */
export function addTitle(style: TitleStyle = 'clean'): void {
  const { project } = useEditorStore.getState()

  if (isNil(project)) {
    return
  }

  const clip: EditorClip = {
    ...emptyClip('title'),
    label: 'Title',
    durationFrames: STILL_SEC * project.fps,
    title: applyTitleStyle(NEW_TITLE, style),
    box: { x: 0, y: 0.5 - TITLE_HEIGHT / 2, width: 1, height: TITLE_HEIGHT },
  }

  insert(titleBox(project, clip), {})
}
