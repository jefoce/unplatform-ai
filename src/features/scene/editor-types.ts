import type { BodyPose, HandSide, PoseJoint } from '@/core/scene/body-pose'
import type { Vec3 } from '@/core/scene/camera-moves'
import type { ObjectTransform } from '@/core/scene/scene-object'
import type { FaceWeights } from '@/core/scene/scene-preset'

import type { FacingTarget } from './face-tool'
import type { PosingTarget } from './pose-pointer'
import type { SceneTool, SceneView } from './scene-tools'

/** What the user did in the picture. */
export interface EditorEvents {
  onSelect: (id: string | null, isAdding: boolean) => void
  onTransform: (transform: ObjectTransform) => void
  onJoint: (joint: PoseJoint) => void

  /** With the side that was moved, if it belongs to one. */
  onPose: (pose: BodyPose, moving?: HandSide) => void
  onFace: (weights: FaceWeights) => void
  onFreeView: () => void
}

/** What the picture lets the user change right now. */
export interface EditorState {
  view: SceneView
  tool: SceneTool
  isSnapping: boolean
  transform: ObjectTransform | null

  /** Meters from the foot of the object up to the gizmo. */
  lift: number
  posing: PosingTarget | null
  facing: FacingTarget | null
  joint: PoseJoint | null

  /** Objects to outline, when several are selected. */
  outlined: readonly string[]

  /** Points of the camera path. */
  path: readonly Vec3[]
}
