'use client'

import { isNil } from 'lodash-es'

import { modelPresetOf } from '@/core/mlx/model-options'
import { MLX_GUIDANCE_MAX, MLX_STEPS_MAX, type MlxUserPreset } from '@/core/mlx/user-preset'

import { MlxPresetSlider } from './MlxPresetSlider'

type Settings = Pick<MlxUserPreset, 'steps' | 'guidance'>

interface MlxPresetSettingsProps extends Settings {
  base: string
  onChange: (settings: Settings) => void
}

/** Only the settings this model really uses. */
export function MlxPresetSettings(props: MlxPresetSettingsProps) {
  const { base, steps, guidance } = props
  const model = modelPresetOf(base)

  const handleStepsChange = (value: number | null) => {
    props.onChange({ steps: value, guidance })
  }

  const handleGuidanceChange = (value: number | null) => {
    props.onChange({ steps, guidance: value })
  }

  return (
    <>
      {!isNil(model?.steps) && (
        <MlxPresetSlider
          label="Steps"
          hint="More steps take longer and can add detail."
          value={steps}
          standard={model.steps}
          min={1}
          max={MLX_STEPS_MAX}
          step={1}
          onChange={handleStepsChange}
        />
      )}
      {!isNil(model?.guidance) && (
        <MlxPresetSlider
          label="Guidance"
          hint="Higher follows the prompt more closely. Above 1 a run takes twice as long."
          value={guidance}
          standard={model.guidance}
          min={0}
          max={MLX_GUIDANCE_MAX}
          step={0.5}
          onChange={handleGuidanceChange}
        />
      )}
    </>
  )
}
