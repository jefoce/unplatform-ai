'use client'

import { retimeTrack, type Track, trackKeys } from '@/core/scene/scene-edits'
import type { SceneObject } from '@/core/scene/scene-object'

import { editObject, useSceneStore } from './scene-store'
import { TimelineLane } from './TimelineLane'

interface ObjectLaneProps {
  object: SceneObject
  track: Track
}

/** Place, pose or face keys of the selected object. */
export function ObjectLane(props: ObjectLaneProps) {
  const { object, track } = props

  const isActive = useSceneStore((state) => {
    return state.track === track
  })

  const handleRetime = (from: number, to: number) => {
    editObject(object.id, (current) => {
      return retimeTrack(current, { track, from, to })
    })
  }

  return (
    <TimelineLane
      track={track}
      keys={trackKeys(object, track)}
      isActive={isActive}
      onRetime={handleRetime}
    />
  )
}
