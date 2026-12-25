'use client'

import { isNil } from 'lodash-es'

import { segmentOf } from '@/core/scene/key-track'
import { setWay } from '@/core/scene/object-edits'
import type { FlightKind, SceneObject } from '@/core/scene/scene-object'
import { OptionPopover } from '@/ui/OptionPopover'

import { editObject, useSceneStore } from './scene-store'

const PERSON_WAYS = ['ground', 'jump'] as const
const THING_WAYS = ['ground', 'throw', 'drop'] as const

type Way = 'ground' | FlightKind

const PERSON_LABELS = { ground: 'Walk', jump: 'Jump' }
const THING_LABELS = { ground: 'Move', throw: 'Throw', drop: 'Fall and bounce' }

interface WayFieldProps {
  object: SceneObject
}

/** How the object gets from the key before the playhead to the one after it. */
export function WayField(props: WayFieldProps) {
  const { object } = props

  const at = useSceneStore((state) => {
    return state.at
  })

  const seconds = useSceneStore((state) => {
    return state.document.format.seconds
  })

  // On the very first key the leg that starts there is meant.
  const { from, to } = segmentOf(object.keys, Math.max(at, (object.keys[0]?.at ?? 0) + 0.0001))
  const isPerson = !isNil(object.body)
  const options: readonly Way[] = isPerson ? PERSON_WAYS : THING_WAYS
  const labels: Partial<Record<Way, string>> = isPerson ? PERSON_LABELS : THING_LABELS
  const leg = `${(from.at * seconds).toFixed(1)} to ${(to.at * seconds).toFixed(1)} s`

  const handleWay = (way: Way) => {
    const flight = way === 'ground' ? null : way

    editObject(object.id, (current) => {
      return setWay(current, { at: to.at, way: flight })
    })
  }

  return (
    <div className="flex items-center justify-between text-xs text-fg-2">
      <span>
        How, <span className="tabular-nums">{leg}</span>
      </span>
      <OptionPopover
        label="How it moves here"
        options={options}
        labels={labels}
        value={to.way ?? 'ground'}
        onValueChange={handleWay}
      />
    </div>
  )
}
