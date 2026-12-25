'use client'

import { isEqual, isNil } from 'lodash-es'

import { CAMERA_PRESETS, FRAMING_PRESETS } from '@/core/scene/builtin-presets'
import { clipMoment } from '@/core/scene/object-motion'
import { framingAt, framingOn } from '@/core/scene/scene-document'

import { setFraming } from './camera-actions'
import { CAMERA_ICONS } from './camera-icons'
import { CameraFields } from './CameraFields'
import { CameraPathFields } from './CameraPathFields'
import { ClipFields } from './ClipFields'
import { LookFields } from './LookFields'
import { PanelSection } from './PanelSection'
import { cameraMoment, editScene, useSceneStore } from './scene-store'
import { SceneTile } from './SceneTile'

/** Where the camera stands, how it moves, and the shape of the clip. */
export function CameraPanel() {
  const document = useSceneStore((state) => {
    return state.document
  })

  const isStill = document.format.mode === 'still'
  const hasKeys = !isNil(document.cameraKeys)

  const shotAt = useSceneStore(cameraMoment)

  const current = framingAt(document, shotAt)

  // Ready shots need someone to look at: the selected mannequin or the first one.
  const person = useSceneStore((state) => {
    const people = state.document.objects.filter((object) => {
      return Boolean(object.body)
    })

    return (
      people.find((object) => {
        return object.id === state.selectedId
      }) ?? people[0]
    )
  })

  return (
    <>
      <ClipFields format={document.format} />
      {!isStill && <CameraPathFields />}
      <LookFields document={document} />
      {!isStill && (
        <PanelSection title="Move">
          {CAMERA_PRESETS.map(({ id, title, move }) => {
            const Icon = CAMERA_ICONS[id]

            const handlePick = () => {
              editScene('camera', (scene) => {
                return { ...scene, move, cameraKeys: undefined }
              })

              useSceneStore.setState({ view: 'shot', isPlaying: true })
            }

            return (
              <SceneTile
                key={id}
                title={title}
                pictureId={`camera:${id}`}
                source={null}
                icon={Icon && <Icon size={22} aria-hidden />}
                isActive={!hasKeys && isEqual(move, document.move)}
                onPick={handlePick}
              />
            )
          })}
        </PanelSection>
      )}
      <CameraFields document={document} />
      {person && (
        <PanelSection title="Shot of the person">
          {FRAMING_PRESETS.map(({ id, title, framing }) => {
            const placed = framingOn({
              framing,
              object: person,
              time: clipMoment(shotAt, document.format.seconds),
            })

            const handlePick = () => {
              setFraming(placed)
              useSceneStore.setState({ view: 'shot' })
            }

            return (
              <SceneTile
                key={id}
                title={title}
                pictureId={`framing:${id}`}
                source={{ kind: 'framing', framing }}
                isActive={isEqual(placed, current)}
                onPick={handlePick}
              />
            )
          })}
        </PanelSection>
      )}
    </>
  )
}
