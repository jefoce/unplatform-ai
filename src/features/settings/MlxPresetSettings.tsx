'use client'

import { isNil } from 'lodash-es'

import { modelPresetOf } from '@/core/mlx/model-options'
import {
  MLX_GUIDANCE_MAX,
  MLX_STEP_CACHE_MAX,
  MLX_STEPS_MAX,
  type MlxRunSettings,
} from '@/core/mlx/run-settings'

import { MlxPresetSlider } from './MlxPresetSlider'
import { MlxVideoAndPromptFields } from './MlxVideoAndPromptFields'

interface MlxPresetSettingsProps {
  base: string
  settings: MlxRunSettings

  /** What applies while a setting is not set here. */
  inherited: MlxRunSettings
  onChange: (settings: MlxRunSettings) => void
}

/** Only the settings this model really uses. */
export function MlxPresetSettings(props: MlxPresetSettingsProps) {
  const { base, settings, inherited } = props
  const model = modelPresetOf(base)

  if (isNil(model)) {
    return null
  }

  const handleStepsChange = (steps: number | null) => {
    props.onChange({ ...settings, steps })
  }

  const handleGuidanceChange = (guidance: number | null) => {
    props.onChange({ ...settings, guidance })
  }

  const handleStepCacheChange = (stepCache: number | null) => {
    props.onChange({ ...settings, stepCache })
  }

  return (
    <>
      {!isNil(model.steps) && (
        <MlxPresetSlider
          label="Steps"
          hint="More steps take longer and can add detail."
          value={settings.steps}
          standard={inherited.steps ?? model.steps}
          min={1}
          max={MLX_STEPS_MAX}
          step={1}
          onChange={handleStepsChange}
        />
      )}
      {!isNil(model.guidance) && (
        <MlxPresetSlider
          label="Guidance"
          hint="Higher follows the prompt more closely. Above 1 a run takes twice as long."
          value={settings.guidance}
          standard={inherited.guidance ?? model.guidance}
          min={0}
          max={MLX_GUIDANCE_MAX}
          step={0.5}
          onChange={handleGuidanceChange}
        />
      )}
      {model.hasStepCache && (
        <MlxPresetSlider
          label="Skipped steps"
          hint="Share of steps that reuse the one before. Faster, with small changes in detail."
          value={settings.stepCache}
          standard={inherited.stepCache ?? 0}
          min={0}
          max={MLX_STEP_CACHE_MAX}
          step={0.05}
          onChange={handleStepCacheChange}
        />
      )}
      <MlxVideoAndPromptFields
        model={model}
        settings={settings}
        inherited={inherited}
        onChange={props.onChange}
      />
    </>
  )
}
