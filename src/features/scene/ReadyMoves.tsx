'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { flyAhead, moveAhead, stopMoving } from '@/core/scene/object-edits'
import { clipMoment } from '@/core/scene/object-motion'
import type { FlightKind, SceneObject } from '@/core/scene/scene-object'
import { Button } from '@/ui/Button'

import { editObject, useSceneStore } from './scene-store'

const AHEAD_METERS = 5

interface ReadyMovesProps {
  object: SceneObject
}

/** One click gives a whole movement. Its keys can then be dragged. */
export function ReadyMoves(props: ReadyMovesProps) {
  const { object } = props
  const isMoving = object.keys.length > 1
  const isPerson = !isNil(object.body)

  const fly = (way: FlightKind) => {
    const { clipSeconds } = clipMoment(0, useSceneStore.getState().document.format.seconds)

    const flying = flyAhead({ object, way, clipSeconds })

    if (!flying) {
      toast.error('This is as high as a scene goes. Move it down first', { id: 'scene-drop' })

      return
    }

    editObject(object.id, () => {
      return flying
    })

    useSceneStore.setState({ at: 0, isPlaying: true })
  }

  const handleAhead = () => {
    editObject(object.id, (current) => {
      return moveAhead(current, AHEAD_METERS)
    })
  }

  const handleJump = () => {
    fly('jump')
  }

  const handleThrow = () => {
    fly('throw')
  }

  const handleDrop = () => {
    fly('drop')
  }

  const handleStop = () => {
    editObject(object.id, stopMoving)
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <Button size="sm" variant="soft" onClick={handleAhead}>
        Go ahead
      </Button>
      {isPerson && (
        <Button size="sm" variant="soft" onClick={handleJump}>
          Jump
        </Button>
      )}
      {!isPerson && (
        <>
          <Button size="sm" variant="soft" onClick={handleThrow}>
            Throw
          </Button>
          <Button size="sm" variant="soft" onClick={handleDrop}>
            Drop
          </Button>
        </>
      )}
      <Button size="sm" variant="soft" disabled={!isMoving} onClick={handleStop}>
        Stop
      </Button>
    </div>
  )
}
