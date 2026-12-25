'use client'

import { cameraTrack } from '@/core/scene/camera-edits'

import { retimeCameraKey } from './camera-actions'
import { useSceneStore } from './scene-store'
import { TimelineLane } from './TimelineLane'

/** Always there, because every scene has a camera. */
export function CameraLane() {
  const document = useSceneStore((state) => {
    return state.document
  })

  const isActive = useSceneStore((state) => {
    return state.track === 'camera'
  })

  return (
    <TimelineLane
      track="camera"
      keys={cameraTrack(document)}
      isActive={isActive}
      onRetime={retimeCameraKey}
    />
  )
}
