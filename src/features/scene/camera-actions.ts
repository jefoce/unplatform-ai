import {
  clearCameraKeys,
  placeCamera,
  placeCameraEnd,
  retimeCamera,
  toggleCameraKey,
} from '@/core/scene/camera-edits'
import type { CameraFraming } from '@/core/scene/camera-moves'

import { cameraMoment, editScene, useSceneStore } from './scene-store'

/** Puts the camera there. With camera keys only at the playhead. */
export function setFraming(framing: CameraFraming): void {
  const at = cameraMoment(useSceneStore.getState())

  editScene('framing', (document) => {
    return placeCamera(document, { at, framing })
  })
}

export function setCameraStart(framing: CameraFraming): void {
  editScene('camera-start', (document) => {
    return placeCamera(document, { at: 0, framing })
  })

  useSceneStore.setState({ at: 0, isPlaying: false })
}

/** Ends the camera here and plays the way to it. */
export function setCameraEnd(framing: CameraFraming): void {
  editScene('camera-end', (document) => {
    return placeCameraEnd(document, framing)
  })

  useSceneStore.setState({ at: 0, view: 'shot', isPlaying: true })
}

export function removeCameraKeys(): void {
  editScene('camera-clear', clearCameraKeys)
  useSceneStore.setState({ at: 0, isPlaying: false })
}

export function toggleCameraKeyHere(): void {
  const { at } = useSceneStore.getState()

  editScene('camera-key', (document) => {
    return toggleCameraKey(document, { at, clipSeconds: document.format.seconds })
  })
}

export function retimeCameraKey(from: number, to: number): void {
  editScene('camera-time', (document) => {
    return retimeCamera(document, { from, to })
  })
}
