'use client'

import type { CharacterBody } from '@/core/scene/character-body'
import { Button } from '@/ui/Button'

import { PanelSection } from './PanelSection'
import { editBody } from './scene-actions'
import { useSceneStore } from './scene-store'
import { ToggleRow } from './ToggleRow'
import { useKeyedPose } from './use-keyed-pose'

function handleBridge(isBridged: boolean): void {
  editBody((body) => {
    return { ...body, isBridged }
  })
}

interface PoseMotionFieldsProps {
  body: CharacterBody
}

/** From one pose to another: where the second one goes, and what happens in between. */
export function PoseMotionFields(props: PoseMotionFieldsProps) {
  const { body } = props
  const pose = useKeyedPose(body)
  const isStill = body.poseKeys.length === 1

  // The next pose that is picked lands on the new key at the end.
  const handleEnd = () => {
    editBody((current) => {
      return {
        ...current,
        isBridged: current.isBridged ?? true,
        poseKeys: [
          { at: 0, pose },
          { at: 1, pose },
        ],
      }
    })

    useSceneStore.setState({ at: 1, isPlaying: false, track: 'pose' })
  }

  return (
    <PanelSection title="From pose to pose" layout="rows">
      {isStill && (
        <>
          <Button size="sm" variant="soft" className="w-full" onClick={handleEnd}>
            Add an end pose
          </Button>
          <p className="mt-2 text-xxs text-fg-3">
            Then pick or bend the pose for the end. The steps in between are filled in.
          </p>
        </>
      )}
      {!isStill && (
        <ToggleRow
          label="Fill in the steps between"
          isOn={body.isBridged === true}
          onChange={handleBridge}
        />
      )}
    </PanelSection>
  )
}
