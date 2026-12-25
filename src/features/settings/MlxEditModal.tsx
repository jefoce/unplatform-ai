'use client'

import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'

import { MlxSettingsModal } from './MlxSettingsModal'
import type { RunMlxAction } from './use-mlx'

interface MlxEditModalProps {
  memoryLimitBytes: number

  /** Model whose pencil was clicked. Null while no window is open. */
  model: MlxModelView | null

  /** Every installed or loading LoRA and add-on. */
  loras: readonly MlxModelView[]
  onClose: () => void
  onRun: RunMlxAction
}

/** The one window behind the pencil of a model. A new model starts with a fresh draft. */
export function MlxEditModal(props: MlxEditModalProps) {
  const { model, ...rest } = props

  if (isNil(model)) {
    return null
  }

  return <MlxSettingsModal key={model.id} model={model} {...rest} />
}
