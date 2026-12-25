import { isEmpty } from 'lodash-es'

import { EDITOR_TRACKS_MAX } from './limits'
import { trackClips } from './timeline-math'
import { type EditorProject, type EditorTrack, type EditorTrackKind } from './types'

const PREFIX = { video: 'V', audio: 'A' } satisfies Record<EditorTrackKind, string>

export function tracksOf(project: EditorProject, kind: EditorTrackKind): EditorTrack[] {
  return project.tracks.filter((track) => {
    return track.kind === kind
  })
}

/** Highest number plus one, so a new track never takes the name of a removed one in use. */
function nextTrackId(tracks: EditorTrack[], kind: EditorTrackKind): string {
  const numbers = tracks.map((track) => {
    return Number(track.id.slice(1))
  })

  return `${PREFIX[kind]}${Math.max(0, ...numbers) + 1}`
}

/** Adds a track on the outside: videos on top, sounds at the bottom. */
export function addTrack(project: EditorProject, kind: EditorTrackKind): EditorProject {
  const own = tracksOf(project, kind)

  if (own.length >= EDITOR_TRACKS_MAX) {
    return project
  }

  const track: EditorTrack = {
    id: nextTrackId(own, kind),
    kind,
    isMuted: false,
    isSolo: false,
    volume: 1,
  }

  return { ...project, tracks: [...project.tracks, track] }
}

/** Only an empty track can go, and one of each kind always stays. */
export function canRemoveTrack(project: EditorProject, track: EditorTrack): boolean {
  return isEmpty(trackClips(project, track.id)) && tracksOf(project, track.kind).length > 1
}

export function removeTrack(project: EditorProject, trackId: string): EditorProject {
  const tracks = project.tracks.filter((track) => {
    return track.id !== trackId || !canRemoveTrack(project, track)
  })

  return { ...project, tracks }
}
