'use client'

import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { isAccessError } from '@/core/mlx/repo-terms'

import { MlxRowTerms } from './MlxRowTerms'
import type { RunMlxAction } from './use-mlx'

interface MlxRowProblemProps {
  model: MlxModelView
  isBusy: boolean
  onRun: RunMlxAction
}

/** Why a download stopped: terms to agree to, or an error line for anything else. */
export function MlxRowProblem(props: MlxRowProblemProps) {
  const { model } = props

  if (isNil(model.error)) {
    return null
  }

  if (isAccessError(model.error)) {
    return <MlxRowTerms model={model} isBusy={props.isBusy} onRun={props.onRun} />
  }

  return (
    <p role="alert" className="text-xxs text-danger">
      {model.error}
    </p>
  )
}
