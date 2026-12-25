'use client'

import { OBJECT_LOOPS, type ObjectLoop, type SceneObject } from '@/core/scene/scene-object'
import { OptionPopover } from '@/ui/OptionPopover'

import { PanelSection } from './PanelSection'
import { ReadyMoves } from './ReadyMoves'
import { editObject, editScene, useSceneStore } from './scene-store'
import { ToggleRow } from './ToggleRow'
import { WayField } from './WayField'

const LOOP_LABELS = { none: 'No loop', spin: 'Spin', bob: 'Bounce', sway: 'Sway' }

interface MovementFieldsProps {
  object: SceneObject
}

/** Ready movement, loops, and how the object follows its keys. */
export function MovementFields(props: MovementFieldsProps) {
  const { object } = props
  const { id } = object
  const isMoving = object.keys.length > 1

  const isFollowed = useSceneStore((state) => {
    return state.document.followId === id
  })

  const isAimed = useSceneStore((state) => {
    return state.document.aimId === id
  })

  const handleLoop = (loop: ObjectLoop) => {
    editObject(id, (current) => {
      return { ...current, loop }
    })
  }

  const handleSmooth = (isSmooth: boolean) => {
    editObject(id, (current) => {
      return { ...current, isSmooth }
    })
  }

  const handleCurve = (isCurved: boolean) => {
    editObject(id, (current) => {
      return { ...current, isCurved }
    })
  }

  const handleFacing = (isFacingPath: boolean) => {
    editObject(id, (current) => {
      return { ...current, isFacingPath }
    })
  }

  const handleFollow = (isOn: boolean) => {
    const followId = isOn ? id : undefined

    editScene('follow', (document) => {
      return { ...document, followId }
    })
  }

  const handleAim = (isOn: boolean) => {
    const aimId = isOn ? id : undefined

    editScene('aim', (document) => {
      return { ...document, aimId }
    })
  }

  return (
    <PanelSection title="Movement" layout="rows">
      <div className="space-y-3">
        <ReadyMoves object={object} />
        <div className="flex items-center justify-between text-xs text-fg-2">
          <span>Loop</span>
          <OptionPopover
            label="Loop"
            options={OBJECT_LOOPS}
            labels={LOOP_LABELS}
            value={object.loop}
            onValueChange={handleLoop}
          />
        </div>
        {isMoving && (
          <>
            <WayField object={object} />
            <ToggleRow label="Smooth path" isOn={object.isCurved === true} onChange={handleCurve} />
            <ToggleRow label="Face the path" isOn={object.isFacingPath} onChange={handleFacing} />
            <ToggleRow label="Soft start and stop" isOn={object.isSmooth} onChange={handleSmooth} />
          </>
        )}
        <ToggleRow label="Camera follows" isOn={isFollowed} onChange={handleFollow} />
        <ToggleRow label="Camera looks at it" isOn={isAimed} onChange={handleAim} />
      </div>
    </PanelSection>
  )
}
