'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { alignSize } from '@/core/mlx/align-size'
import type { MlxModelView } from '@/core/mlx/installed-model'
import { modelPresetOf } from '@/core/mlx/model-options'
import { MLX_SIDE_MAX, type MlxSize, sizeIssue, sizeLabelOf } from '@/core/mlx/user-preset'
import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'
import { Field } from '@/ui/form/Field'
import { NumberInput } from '@/ui/form/NumberInput'

import { maxSizeText, sizeMemory, startSizeOf } from './mlx-preset-draft'

interface MlxPresetSizeProps {
  model: MlxModelView
  memoryLimitBytes: number
  onAdd: (size: MlxSize) => void
}

/** Width and height of a new resolution, with the memory a run takes. */
export function MlxPresetSize(props: MlxPresetSizeProps) {
  const { model } = props
  const [draft, setDraft] = useState(startSizeOf(model))
  const own = modelPresetOf(model.base)
  let size = draft

  if (!isNil(own)) {
    size = alignSize(draft, own)
  }

  const issue = sizeIssue(size, model.base)
  const memory = sizeMemory({ size, model, limitBytes: props.memoryLimitBytes })

  const handleWidthChange = (width: number | null) => {
    setDraft({ ...draft, width: width ?? 0 })
  }

  const handleHeightChange = (height: number | null) => {
    setDraft({ ...draft, height: height ?? 0 })
  }

  // Shows the size that will really be used.
  const handleAlign = () => {
    setDraft(size)
  }

  const handleAdd = () => {
    props.onAdd(size)
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        <Field label="Width">
          <NumberInput
            value={draft.width}
            max={MLX_SIDE_MAX}
            onValueChange={handleWidthChange}
            onBlur={handleAlign}
          />
        </Field>
        <Field label="Height">
          <NumberInput
            value={draft.height}
            max={MLX_SIDE_MAX}
            onValueChange={handleHeightChange}
            onBlur={handleAlign}
          />
        </Field>
        <Button
          size="sm"
          variant="soft"
          className="h-9"
          disabled={!isNil(issue)}
          onClick={handleAdd}
        >
          Add {sizeLabelOf(size)}
        </Button>
      </div>
      <p className="text-xxs text-fg-2">
        Aligned to steps of {own?.sideStep} pixels. {maxSizeText(model.base)}
      </p>
      <p className={cn('text-xxs text-fg-2', memory.isTooMuch && 'text-danger')}>{memory.text}</p>
      {!isNil(issue) && (
        <p role="alert" className="text-xxs text-danger">
          {issue}
        </p>
      )}
    </div>
  )
}
