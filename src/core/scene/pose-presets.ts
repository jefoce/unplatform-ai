import { restingBody } from './body-rest'
import { ACTION_POSES } from './poses-action'
import { EFFORT_POSES } from './poses-effort'
import { GROUND_POSES } from './poses-ground'
import { SITTING_POSES } from './poses-sitting'
import { STANDING_POSES } from './poses-standing'
import type { PosePreset } from './scene-preset'

interface PoseGroup {
  id: string
  title: string
  presets: readonly PosePreset[]
}

/** Poses as they look on this body: a hand on the hip lies on the skin, and crossed legs on each other. */
function onBody(presets: readonly PosePreset[]): PosePreset[] {
  return presets.map((preset) => {
    return { ...preset, pose: restingBody(preset.pose) }
  })
}

export const POSE_GROUPS: readonly PoseGroup[] = [
  { id: 'standing', title: 'Standing', presets: onBody(STANDING_POSES) },
  { id: 'action', title: 'Action', presets: onBody([...ACTION_POSES, ...EFFORT_POSES]) },
  { id: 'sitting', title: 'Sitting and kneeling', presets: onBody(SITTING_POSES) },
  { id: 'ground', title: 'On the ground', presets: onBody(GROUND_POSES) },
]

export const POSE_PRESETS: readonly PosePreset[] = POSE_GROUPS.flatMap((group) => {
  return group.presets
})

export function posePreset(id: string): PosePreset {
  const preset = POSE_PRESETS.find((candidate) => {
    return candidate.id === id
  })

  if (!preset) {
    throw new Error(`Unknown pose ${id}`)
  }

  return preset
}
