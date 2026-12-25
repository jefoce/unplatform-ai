import type { BodyPose } from '@/core/scene/body-pose'
import type { CharacterBody } from '@/core/scene/character-body'
import { type ClipMoment, clipMoment } from '@/core/scene/object-motion'
import { keyedPose } from '@/core/scene/pose-bridge'

import { useSceneStore } from './scene-store'

/** The moment under the playhead. */
export function useClipTime(): ClipMoment {
  const at = useSceneStore((state) => {
    return state.at
  })

  const seconds = useSceneStore((state) => {
    return state.document.format.seconds
  })

  return clipMoment(at, seconds)
}

/** Pose of a person under the playhead, as it is edited. */
export function useKeyedPose(body: CharacterBody): BodyPose {
  return keyedPose(body, useClipTime())
}
