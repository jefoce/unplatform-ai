import { isEmpty, isNil } from 'lodash-es'

import { bundleOf, bundlePartsOf } from '@/core/mlx/bundles'
import type { MlxModelView } from '@/core/mlx/installed-model'

import { MlxBundlePartRow } from './MlxBundlePartRow'

interface MlxIncludedFixProps {
  base: string
  installed: readonly MlxModelView[]
}

/** The add-on that downloads with a model, because it repairs a flaw of that model. */
export function MlxIncludedFix(props: MlxIncludedFixProps) {
  const bundle = bundleOf(props.base)

  if (isNil(bundle) || !bundle.isIncluded) {
    return null
  }

  const missing = bundlePartsOf(bundle, props.installed).filter((part) => {
    return isNil(part.added)
  })

  if (isEmpty(missing)) {
    return null
  }

  return (
    <div className="space-y-2">
      <p className="text-xxs text-fg-2">Downloads with it. {bundle.text}</p>
      <ul>
        {missing.map((part) => {
          return <MlxBundlePartRow key={part.pinned.path} part={part} />
        })}
      </ul>
    </div>
  )
}
