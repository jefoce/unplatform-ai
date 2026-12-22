'use client'

import { UNKNOWN_BASE } from '@/core/mlx/installed-model'
import { IMAGE_PRESETS, VIDEO_PRESETS } from '@/core/mlx/model-presets'

import { MlxChoiceField } from './MlxChoiceField'

const BASES = [UNKNOWN_BASE, ...Object.keys(IMAGE_PRESETS), ...Object.keys(VIDEO_PRESETS)]

interface MlxRunAsFieldProps {
  value: string
  onChange: (base: string) => void
}

/** Which known model an unproven one is loaded as. */
export function MlxRunAsField(props: MlxRunAsFieldProps) {
  return (
    <div className="space-y-1">
      <MlxChoiceField
        label="Run as"
        options={BASES}
        labels={{ [UNKNOWN_BASE]: 'Not set: only keep the files' }}
        value={props.value.toLowerCase()}
        onChange={props.onChange}
      />
      <p className="text-xxs text-fg-2">
        Pick the original model this one was made from. If it does not fit, a run fails with the
        reason. Nothing is damaged.
      </p>
    </div>
  )
}
