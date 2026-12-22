'use client'

import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { MLX_SIDE_MAX, type MlxSize, sideStepOf } from '@/core/mlx/user-preset'
import { Field } from '@/ui/form/Field'
import { NumberInput } from '@/ui/form/NumberInput'
import { SegmentedControl } from '@/ui/SegmentedControl'

import { maxSizeText, startSizeOf } from './mlx-preset-draft'

const SIZE_MODES = [
  { value: 'standard', label: 'Standard sizes' },
  { value: 'exact', label: 'Exact size' },
] as const

type SizeMode = (typeof SIZE_MODES)[number]['value']

interface MlxPresetSizeProps {
  model: MlxModelView
  size: MlxSize | null
  onChange: (size: MlxSize | null) => void
}

/** The model's own size list, or one exact width and height. */
export function MlxPresetSize(props: MlxPresetSizeProps) {
  const { model, size } = props
  const isStandard = isNil(size)
  const mode: SizeMode = isStandard ? 'standard' : 'exact'

  const handleModeChange = (next: SizeMode) => {
    if (next === 'standard') {
      props.onChange(null)

      return
    }

    props.onChange(size ?? startSizeOf(model))
  }

  const handleWidthChange = (width: number | null) => {
    if (!isNil(size)) {
      props.onChange({ ...size, width: width ?? 0 })
    }
  }

  const handleHeightChange = (height: number | null) => {
    if (!isNil(size)) {
      props.onChange({ ...size, height: height ?? 0 })
    }
  }

  return (
    <div className="space-y-3">
      <SegmentedControl
        label="Size"
        size="sm"
        options={[...SIZE_MODES]}
        value={mode}
        onChange={handleModeChange}
      />
      {!isNil(size) && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Width">
            <NumberInput value={size.width} max={MLX_SIDE_MAX} onValueChange={handleWidthChange} />
          </Field>
          <Field label="Height">
            <NumberInput
              value={size.height}
              max={MLX_SIDE_MAX}
              onValueChange={handleHeightChange}
            />
          </Field>
          <p className="col-span-2 text-xxs text-fg-2">
            Rounded to the nearest {sideStepOf(model.kind)} pixels. {maxSizeText(model.base)}
          </p>
        </div>
      )}
    </div>
  )
}
