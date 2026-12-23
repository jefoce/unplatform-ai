'use client'

import { isEmpty } from 'lodash-es'
import type { ChangeEvent } from 'react'

import type { MlxModelPreset } from '@/core/mlx/model-presets'
import { MLX_DECODERS, type MlxDecoder, type MlxRunSettings } from '@/core/mlx/run-settings'
import { Field } from '@/ui/form/Field'
import { Input } from '@/ui/form/Input'

import { MlxChoiceField } from './MlxChoiceField'

const STANDARD = 'standard'
const AUTO = 'auto'

const DECODER_LABELS = {
  [AUTO]: 'Auto: best up to 5 seconds at 480p',
  best: 'Best: finer hair and skin, much more memory',
  fast: 'Fast',
} satisfies Record<MlxDecoder | typeof AUTO, string>

interface MlxVideoAndPromptFieldsProps {
  model: MlxModelPreset
  settings: MlxRunSettings
  inherited: MlxRunSettings
  onChange: (settings: MlxRunSettings) => void
}

function hasDecoderChoice(model: MlxModelPreset): boolean {
  return model.video?.hasDecoderChoice === true
}

/** Decoder, scheduler and negative prompt, where the model has them. */
export function MlxVideoAndPromptFields(props: MlxVideoAndPromptFieldsProps) {
  const { model, settings, inherited } = props

  const handleNegativeChange = (event: ChangeEvent<HTMLInputElement>) => {
    const text = event.target.value
    const isCleared = text === ''
    const negativePrompt = isCleared ? null : text

    props.onChange({ ...settings, negativePrompt })
  }

  const handleSchedulerChange = (value: string) => {
    const scheduler = value === STANDARD ? null : value

    props.onChange({ ...settings, scheduler })
  }

  const handleDecoderChange = (value: string) => {
    const found = MLX_DECODERS.find((item) => {
      return item === value
    })

    props.onChange({ ...settings, decoder: found ?? null })
  }

  return (
    <>
      {hasDecoderChoice(model) && (
        <MlxChoiceField
          label="Decoder"
          options={[AUTO, ...MLX_DECODERS]}
          labels={DECODER_LABELS}
          value={settings.decoder ?? inherited.decoder ?? AUTO}
          onChange={handleDecoderChange}
        />
      )}
      {!isEmpty(model.schedulers) && (
        <MlxChoiceField
          label="Scheduler"
          options={[STANDARD, ...model.schedulers]}
          labels={{ [STANDARD]: 'Standard' }}
          value={settings.scheduler ?? inherited.scheduler ?? STANDARD}
          onChange={handleSchedulerChange}
        />
      )}
      {model.hasNegativePrompt && (
        <Field
          label="Negative prompt"
          hint="What to keep out. For images it needs guidance above 1."
        >
          <Input
            value={settings.negativePrompt ?? ''}
            placeholder={inherited.negativePrompt ?? 'Not set'}
            onChange={handleNegativeChange}
          />
        </Field>
      )}
    </>
  )
}
