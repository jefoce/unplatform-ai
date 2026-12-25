'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import {
  type BodyBuild,
  BUILD_AREAS,
  BUILD_LABELS,
  type BuildArea,
  buildOf,
  type PartBuild,
  withBuild,
} from '@/core/scene/body-build'
import type { CharacterBody } from '@/core/scene/character-body'
import { Button } from '@/ui/Button'

import { BuildPresets } from './BuildPresets'
import { PanelSection } from './PanelSection'
import { PanelSlider } from './PanelSlider'
import { editBody } from './scene-actions'

function setBuild(build: BodyBuild | undefined): void {
  editBody((body) => {
    return { ...body, build }
  })
}

function signed(value: number): string {
  const percent = Math.round(value * 100)
  const sign = percent > 0 ? '+' : ''

  return `${sign}${String(percent)}%`
}

/** Only people have a body. Things have a color instead. */
interface BuildFieldsProps {
  body: CharacterBody | undefined
}

/** Fat and muscle: a ready build first, then the whole body or one part of it. */
export function BuildFields(props: BuildFieldsProps) {
  const { body } = props
  const build = body?.build
  const [area, setArea] = useState<BuildArea>('whole')
  const own = buildOf(build, area)

  if (isNil(body)) {
    return null
  }

  const change = (part: Partial<PartBuild>) => {
    setBuild(withBuild(build, { [area]: { ...own, ...part } }))
  }

  const handleFat = (percent: number) => {
    change({ fat: percent / 100 })
  }

  const handleMuscle = (percent: number) => {
    change({ muscle: percent / 100 })
  }

  return (
    <PanelSection title="Body" layout="rows">
      <BuildPresets build={build} onPick={setBuild} />
      <div role="group" aria-label="Part of the body" className="mb-1 grid grid-cols-4 gap-1">
        {BUILD_AREAS.map((item) => {
          const isActive = item === area
          const isChanged = item !== 'whole' && !isNil(build?.[item])
          const variant = isActive ? 'soft' : 'ghost'

          const handleArea = () => {
            setArea(item)
          }

          return (
            <Button
              key={item}
              size="sm"
              variant={variant}
              aria-pressed={isActive}
              className="px-1"
              onClick={handleArea}
            >
              {BUILD_LABELS[item]}
              {isChanged && <span aria-hidden className="size-1 rounded-full bg-accent" />}
            </Button>
          )
        })}
      </div>
      <PanelSlider
        label="Fat"
        min={-100}
        max={100}
        value={Math.round(own.fat * 100)}
        text={signed(own.fat)}
        onChange={handleFat}
      />
      <PanelSlider
        label="Muscle"
        min={-100}
        max={100}
        value={Math.round(own.muscle * 100)}
        text={signed(own.muscle)}
        onChange={handleMuscle}
      />
    </PanelSection>
  )
}
