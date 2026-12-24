import { isNil } from 'lodash-es'

import type { MlxBundlePart } from '@/core/mlx/bundles'
import { loraIdOf } from '@/core/mlx/installed-id'
import type { MlxModelView } from '@/core/mlx/installed-model'
import { linkOfLora } from '@/core/mlx/lora-recipes'
import { ModelLicenseLink } from '@/features/models/ModelLicenseLink'

import { downloadSizeText } from './download-size-text'
import { useBytesLeft } from './use-bytes-left'

interface MlxBundlePartRowProps {
  part: MlxBundlePart<MlxModelView>
}

/** One download of a bundle: name, page with the license, and size. */
export function MlxBundlePartRow(props: MlxBundlePartRowProps) {
  const { pinned, added } = props.part
  const isMissing = isNil(added)
  const bytesLeft = useBytesLeft()
  const id = loraIdOf(pinned.repoId, pinned.path)
  const size = downloadSizeText(bytesLeft(id, pinned.bytes))
  const state = isMissing ? size : 'Added'

  return (
    <li className="flex items-baseline justify-between gap-3 text-xs">
      <div className="min-w-0">
        <p className="truncate text-fg">{pinned.title}</p>
        <p className="text-xxs text-fg-2">
          License: <ModelLicenseLink url={linkOfLora(pinned)} label={pinned.repoId} />
        </p>
      </div>
      <span className="shrink-0 text-fg-2">{state}</span>
    </li>
  )
}
