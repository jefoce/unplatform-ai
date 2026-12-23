'use client'

import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { resumeMlxModel } from '@/lib/api/mlx'
import { Button } from '@/ui/Button'

import { MlxTermsBox } from './MlxTermsBox'
import type { RunMlxAction } from './use-mlx'
import { gatedRepoOf, useMlxTerms } from './use-mlx-terms'

interface MlxRowTermsProps {
  model: MlxModelView
  isBusy: boolean
  onRun: RunMlxAction
}

/** Terms under a download that stopped for lack of access. Without them, the reason itself. */
export function MlxRowTerms(props: MlxRowTermsProps) {
  const { model, isBusy } = props
  const { repoId } = model
  const terms = useMlxTerms(gatedRepoOf({ repoId, isGated: true }))

  const handleAgree = () => {
    void props.onRun(async () => {
      await terms.agree()

      return resumeMlxModel(model.id)
    })
  }

  const isLoading = terms.isNeeded && isNil(terms.data) && isNil(terms.error)

  if (isLoading) {
    return null
  }

  if (isNil(terms.data) || !terms.isNeeded) {
    return (
      <p role="alert" className="text-xxs text-danger">
        {model.error}
      </p>
    )
  }

  return (
    <div className="space-y-2">
      <MlxTermsBox terms={terms} />
      {terms.canAgree && (
        <Button
          size="sm"
          variant="primary"
          disabled={isBusy || !terms.isReady}
          onClick={handleAgree}
        >
          {terms.confirmLabel}
        </Button>
      )}
    </div>
  )
}
