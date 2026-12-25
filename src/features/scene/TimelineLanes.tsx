'use client'

import { isNil } from 'lodash-es'

import { type Track, TRACKS } from '@/core/scene/scene-edits'

import { CameraLane } from './CameraLane'
import { ObjectLane } from './ObjectLane'
import { useSceneStore, useSelectedObject } from './scene-store'
import { VoiceLane } from './VoiceLane'

const MOVE_ONLY: readonly Track[] = ['move']

/** The camera, then the selected object. A mannequin has a pose and a face lane too. */
export function TimelineLanes() {
  const object = useSelectedObject()

  const clipSeconds = useSceneStore((state) => {
    return state.document.format.seconds
  })

  const hasBody = !isNil(object?.body)
  const lanes = hasBody ? TRACKS : MOVE_ONLY

  return (
    <>
      <CameraLane />
      {isNil(object) && (
        <p className="mt-2 text-xs text-fg-3">Select an object to see and move its keys.</p>
      )}
      {object &&
        lanes.map((lane) => {
          return <ObjectLane key={lane} object={object} track={lane} />
        })}
      {object?.body?.speech && (
        <VoiceLane
          key={object.id}
          objectId={object.id}
          speech={object.body.speech}
          clipSeconds={clipSeconds}
        />
      )}
    </>
  )
}
