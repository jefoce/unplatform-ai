'use client'

import { isPoseLimb, type PoseJoint } from '@/core/scene/body-pose'
import type { Vec3 } from '@/core/scene/camera-moves'
import type { CharacterBody } from '@/core/scene/character-body'

import { useStageEditor } from './editor-context'
import { poseSelected } from './scene-actions'
import { ToolSlider } from './ToolSlider'
import { useKeyedPose } from './use-keyed-pose'

const TURNS = [
  { label: 'Bend', limit: 90 },
  { label: 'Turn', limit: 90 },
  { label: 'Lean', limit: 90 },
] as const

interface JointSlidersProps {
  joint: PoseJoint
  body: CharacterBody
}

/** Exact turns of the selected joint. Limbs only twist, their direction is dragged. */
export function JointSliders(props: JointSlidersProps) {
  const { joint, body } = props
  const editor = useStageEditor()

  const pose = useKeyedPose(body)

  if (isPoseLimb(joint)) {
    const handleTwist = (value: number) => {
      poseSelected({ ...pose, twists: { ...pose.twists, [joint]: value } })
    }

    return (
      <ToolSlider
        label="Twist"
        value={pose.twists[joint] ?? 0}
        limit={120}
        unit="°"
        onChange={handleTwist}
      />
    )
  }

  const turn = pose.turns[joint] ?? [0, 0, 0]

  return TURNS.map(({ label, limit }, index) => {
    const handleTurn = (value: number) => {
      const next: Vec3 = [turn[0], turn[1], turn[2]]

      next[index as 0 | 1 | 2] = value
      editor?.setJointTurn(joint, next)
    }

    return (
      <ToolSlider
        key={label}
        label={label}
        value={turn[index as 0 | 1 | 2]}
        limit={limit}
        unit="°"
        onChange={handleTurn}
      />
    )
  })
}
