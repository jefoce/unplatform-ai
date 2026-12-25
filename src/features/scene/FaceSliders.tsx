'use client'

import { isEmpty } from 'lodash-es'
import type { ReactNode } from 'react'

import { controlValue, type FaceControlGroup, setControl } from '@/core/scene/face-controls'
import type { FaceWeights } from '@/core/scene/scene-preset'

import { PanelSection } from './PanelSection'
import { PanelSlider } from './PanelSlider'
import { faceSelected } from './scene-actions'

interface FaceSlidersProps {
  groups: readonly FaceControlGroup[]
  weights: FaceWeights

  /** Button next to the first title. */
  action?: ReactNode
}

/** Fine control. Two-way sliders rest in the middle. */
export function FaceSliders(props: FaceSlidersProps) {
  const { groups, weights, action } = props

  return groups.map((group, index) => {
    const groupAction = index === 0 ? action : undefined

    return (
      <PanelSection key={group.title} title={group.title} layout="rows" action={groupAction}>
        {group.controls.map((item) => {
          const value = Math.round(controlValue(weights, item) * 100)
          const hasLess = !isEmpty(item.less)
          const min = hasLess ? -100 : 0

          const handleChange = (next: number) => {
            faceSelected(setControl({ weights, item, value: next / 100 }))
          }

          return (
            <PanelSlider
              key={item.id}
              label={item.title}
              value={value}
              min={min}
              max={100}
              text={String(value)}
              onChange={handleChange}
            />
          )
        })}
      </PanelSection>
    )
  })
}
