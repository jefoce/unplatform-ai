'use client'

import { isNil } from 'lodash-es'

import { jointName } from './joint-names'
import { JointSliders } from './JointSliders'
import { useSceneStore, useSelectedCharacter } from './scene-store'
import { ToolGroup } from './ToolGroup'

/** Takes the place of the selection group while posing. */
export function JointControls() {
  const character = useSelectedCharacter()

  const joint = useSceneStore((state) => {
    return state.joint
  })

  return (
    <ToolGroup label="Joint" className="h-10 gap-3 px-3">
      {(isNil(joint) || isNil(character?.body)) && (
        <span className="text-xs text-fg-2">
          Drag a hand, foot, elbow or knee. Click to turn it.
        </span>
      )}
      {!isNil(joint) && !isNil(character?.body) && (
        <>
          <span className="text-xs font-semibold text-fg">{jointName(joint)}</span>
          <JointSliders joint={joint} body={character.body} />
        </>
      )}
    </ToolGroup>
  )
}
