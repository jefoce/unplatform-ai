import {
  type EditorClip,
  type EditorProject,
  EditorProjectSchema,
  FULL_BOX,
  NO_ADJUST,
} from '@/core/editor/types'

/** One two-second video clip at the start of V1. */
export function editorClip(patch: Partial<EditorClip>): EditorClip {
  return {
    id: 'one',
    trackId: 'V1',
    label: '',
    kind: 'video',
    sourceRef: 'uploads/a',
    startFrame: 0,
    durationFrames: 48,
    sourceInSec: 0,
    sourceDurationSec: 60,
    sourceSize: { width: 1920, height: 1080 },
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
    motionBlur: 0,
    grade: null,
    gradeVersionId: null,
    mask: null,
    lines: [],
    beats: [],
    look: 'none',
    lookAmount: 100,
    adjust: NO_ADJUST,
    effects: [],
    title: null,
    ...patch,
  }
}

export function editorProject(clips: EditorClip[]): EditorProject {
  return EditorProjectSchema.parse({
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Test',
    size: { width: 1920, height: 1080 },
    fps: 24,
    tracks: [
      { id: 'V1', kind: 'video' },
      { id: 'V2', kind: 'video' },
      { id: 'A1', kind: 'audio' },
      { id: 'A2', kind: 'audio' },
    ],
    clips,
  })
}
