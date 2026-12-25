import type { SceneItem } from '../../src/core/api/scenes'
import { START_FORMAT } from '../../src/core/scene/clip'
import type { SceneDocument } from '../../src/core/scene/scene-document'
import { startSession } from '../../src/features/scene/scene-session'
import { editScene } from '../../src/features/scene/scene-store'

export const EMPTY_SCENE: SceneDocument = {
  look: 'clay',
  light: 'day',
  format: START_FORMAT,
  framing: { target: [0, 1, 0], distance: 4, azimuthDeg: 0, elevationDeg: 0, fovDeg: 34 },
  move: { kind: 'static', amount: 0, ease: 'linear', shake: 0 },
  objects: [],
}

/** A card with a newer picture and an older clip. */
export function sceneCard(id: string, change: Partial<SceneItem> = {}): SceneItem {
  const render = { hash: '', width: 1, height: 1, createdAt: '' }

  return {
    id,
    title: `Scene ${id.slice(0, 4)}`,
    createdAt: '',
    updatedAt: '',
    favorite: false,
    document: EMPTY_SCENE,
    output: 'grey',
    renders: [
      { ...render, uploadId: 'new-picture', kind: 'image' },
      { ...render, uploadId: 'old-clip', kind: 'video' },
    ],
    currentUploadId: null,
    ...change,
  }
}

/** Opens a card the way the 3D tab does. */
export async function openCard(id: string): Promise<void> {
  await startSession({ purpose: 'library', source: { kind: 'record', scene: sceneCard(id) } })
}

export function brighten(): void {
  editScene('light', (document) => {
    return { ...document, light: 'soft' }
  })
}
