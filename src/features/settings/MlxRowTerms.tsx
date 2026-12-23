'use client'

import { isNil } from 'lodash-es'

import { isCivitaiRepo } from '@/core/mlx/civitai'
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

/** Terms under a failed download, when they are what stopped it. */
export function MlxRowTerms(props: MlxRowTermsProps) {
  const { model, isBusy } = props
  const { repoId } = model
  const terms = useMlxTerms(gatedRepoOf({ repoId, isGated: !isCivitaiRepo(repoId) }))

  const handleAgree = () => {
    void props.onRun(async () => {
      await terms.agree()

      return resumeMlxModel(model.id)
    })
  }

  // A download can fail for other reasons, so nothing shows until the terms are known.
  if (isNil(terms.data) || !terms.isNeeded) {
    return null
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
