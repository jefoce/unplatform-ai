'use client'

import { isEmpty, isNil } from 'lodash-es'
import { Sparkles } from 'lucide-react'

import { bundleOf, bundlePartsOf } from '@/core/mlx/bundles'
import type { MlxModelView } from '@/core/mlx/installed-model'
import { useBoolean } from '@/lib/use-boolean'
import { Button } from '@/ui/Button'

import { MlxBundleModal } from './MlxBundleModal'
import type { RunMlxAction } from './use-mlx'

interface MlxBundleButtonProps {
  model: MlxModelView
  loras: readonly MlxModelView[]
  isBusy: boolean
  onRun: RunMlxAction
}

/** Offers the tested add-ons until they are downloaded and the user has turned them on or off. */
export function MlxBundleButton(props: MlxBundleButtonProps) {
  const { model, loras } = props
  const modal = useBoolean(false)
  const bundle = bundleOf(model.base)

  if (isNil(bundle)) {
    return null
  }

  const parts = bundlePartsOf(bundle, loras)

  const missing = parts.filter((part) => {
    return isNil(part.added)
  })

  const isWaiting = parts.some((part) => {
    return !isNil(part.added) && part.added.state !== 'installed'
  })

  const isUndecided = isNil(model.settings.isTwoSize)

  return (
    <>
      {isEmpty(missing) && isWaiting && !isUndecided && (
        <p className="pl-10 text-xxs text-fg-2">
          {bundle.title} works when all {parts.length} downloads are done.
        </p>
      )}
      {(!isEmpty(missing) || isUndecided) && (
        <Button
          size="sm"
          variant="ghost"
          className="ml-7"
          disabled={props.isBusy}
          onClick={modal.on}
        >
          <Sparkles size={14} aria-hidden />
          {bundle.title}
        </Button>
      )}
      {modal.value && (
        <MlxBundleModal
          model={model}
          bundle={bundle}
          parts={parts}
          onClose={modal.off}
          onRun={props.onRun}
        />
      )}
    </>
  )
}
