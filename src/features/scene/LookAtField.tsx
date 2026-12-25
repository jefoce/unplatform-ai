'use client'

import { isNil } from 'lodash-es'

import { LOOK_AT_CAMERA } from '@/core/scene/character-body'
import { objectTitle } from '@/core/scene/object-title'
import type { SceneObject } from '@/core/scene/scene-object'
import { isLookBehind } from '@/core/scene/shot-camera'
import { OptionPopover } from '@/ui/OptionPopover'

import { editBody } from './scene-actions'
import { useSceneStore } from './scene-store'
import { useClipTime } from './use-keyed-pose'

const NOWHERE = 'nowhere'

interface LookAtFieldProps {
  person: SceneObject
}

/** Keeps the eyes and the head on the camera, another person or a thing. */
export function LookAtField(props: LookAtFieldProps) {
  const { person } = props

  const document = useSceneStore((state) => {
    return state.document
  })

  const { objects } = document
  const isTurnedAway = isLookBehind(document, { object: person, moment: useClipTime() })

  const others = objects.filter((object) => {
    return object.id !== person.id
  })

  const labels: Record<string, string> = {
    [NOWHERE]: 'As posed',
    [LOOK_AT_CAMERA]: 'Camera',
  }

  for (const object of others) {
    labels[object.id] = objectTitle(objects, object)
  }

  const options = Object.keys(labels)
  const lookAt = person.body?.lookAt
  const isKnown = !isNil(lookAt) && options.includes(lookAt)
  const value = isKnown ? lookAt : NOWHERE

  const handleLook = (next: string) => {
    editBody((body) => {
      const { lookAt: _before, ...rest } = body

      if (next === NOWHERE) {
        return rest
      }

      return { ...rest, lookAt: next }
    })
  }

  return (
    <div className="border-b border-line p-3">
      <div className="flex items-center justify-between text-xs text-fg-2">
        <span>Looks at</span>
        <OptionPopover
          label="Looks at"
          options={options}
          labels={labels}
          value={value}
          onValueChange={handleLook}
          contentClassName="max-h-80 overflow-y-auto"
        />
      </div>
      {isTurnedAway && (
        <p className="mt-2 text-xxs text-fg-3">
          It is behind this person now. Turn the person to let them see it.
        </p>
      )}
    </div>
  )
}
