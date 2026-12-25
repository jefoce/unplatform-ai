'use client'

import type { SceneDocument } from '@/core/scene/scene-document'
import {
  LIGHT_IDS,
  LIGHT_PRESETS,
  type LightId,
  LOOK_TITLES,
  PEOPLE_LOOKS,
  type PeopleLook,
} from '@/core/scene/scene-looks'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { LightTile } from './LightTile'
import { PanelSection } from './PanelSection'
import { editScene, useSceneStore } from './scene-store'

const LOOKS = PEOPLE_LOOKS.map((look) => {
  return { value: look, label: LOOK_TITLES[look] }
})

function handleLook(look: PeopleLook): void {
  editScene('look', (document) => {
    return { ...document, look }
  })
}

function pickLight(light: LightId): void {
  editScene('light', (document) => {
    return { ...document, light }
  })

  useSceneStore.setState({ view: 'shot' })
}

interface LookFieldsProps {
  document: SceneDocument
}

/** What people are made of, and the light. Video models copy both color and side of the light. */
export function LookFields(props: LookFieldsProps) {
  const { look, light } = props.document

  return (
    <>
      <PanelSection title="People" layout="rows">
        <SegmentedControl
          label="People"
          size="sm"
          className="w-full"
          options={LOOKS}
          value={look}
          onChange={handleLook}
        />
      </PanelSection>
      <PanelSection title="Light">
        {LIGHT_IDS.map((id) => {
          return (
            <LightTile
              key={id}
              preset={LIGHT_PRESETS[id]}
              id={id}
              isActive={id === light}
              onPick={pickLight}
            />
          )
        })}
      </PanelSection>
    </>
  )
}
