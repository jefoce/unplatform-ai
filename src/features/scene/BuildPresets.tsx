'use client'

import { isEqual } from 'lodash-es'

import { type BodyBuild, BUILD_PRESETS } from '@/core/scene/body-build'
import { Button } from '@/ui/Button'

interface BuildPresetsProps {
  build: BodyBuild | undefined
  onPick: (build: BodyBuild | undefined) => void
}

/** Ready builds to start from. */
export function BuildPresets(props: BuildPresetsProps) {
  const { build } = props

  return (
    <div role="group" aria-label="Ready builds" className="mb-3 grid grid-cols-3 gap-1">
      {BUILD_PRESETS.map((preset) => {
        const isActive = isEqual(preset.build, build)
        const variant = isActive ? 'primary' : 'soft'

        const handlePick = () => {
          props.onPick(preset.build)
        }

        return (
          <Button
            key={preset.id}
            size="sm"
            variant={variant}
            aria-pressed={isActive}
            onClick={handlePick}
          >
            {preset.title}
          </Button>
        )
      })}
    </div>
  )
}
