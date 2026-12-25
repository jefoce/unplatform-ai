'use client'

import { isEmpty, isNil, sumBy } from 'lodash-es'

import type { MlxBundle, MlxBundlePart } from '@/core/mlx/bundles'
import { loraIdOf } from '@/core/mlx/installed-id'
import type { MlxModelView } from '@/core/mlx/installed-model'
import { addMlxBundle } from '@/lib/api/mlx'
import { formatBytes } from '@/lib/format'
import { useAsyncAction } from '@/lib/use-async-action'
import { useBoolean } from '@/lib/use-boolean'
import { Switch } from '@/ui/form/Switch'
import { Modal } from '@/ui/Modal'
import { ModalActions } from '@/ui/ModalActions'

import { MlxBundlePartRow } from './MlxBundlePartRow'
import { useBytesLeft } from './use-bytes-left'
import type { RunMlxAction } from './use-mlx'

interface MlxBundleModalProps {
  model: MlxModelView
  bundle: MlxBundle
  parts: readonly MlxBundlePart<MlxModelView>[]
  onClose: () => void
  onRun: RunMlxAction
}

/** What a bundle holds and still has to download. One button gets it and turns it on. */
export function MlxBundleModal(props: MlxBundleModalProps) {
  const { model, bundle, parts } = props
  const license = useBoolean(false)
  const bytesLeft = useBytesLeft()

  const missing = parts.filter((part) => {
    return isNil(part.added)
  })

  const hasAll = isEmpty(missing)

  const bytes = sumBy(missing, ({ pinned }) => {
    return bytesLeft(loraIdOf(pinned.repoId, pinned.path), pinned.bytes)
  })

  const downloadLabel = `Download ${formatBytes(bytes)} and turn on`
  const confirmLabel = bytes === 0 ? 'Turn on' : downloadLabel

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      props.onClose()
    }
  }

  const adding = useAsyncAction(async () => {
    const isDone = await props.onRun(() => {
      return addMlxBundle(model.id, { hasAcceptedLicense: license.value })
    })

    if (isDone) {
      props.onClose()
    }
  })

  return (
    <Modal
      open
      onOpenChange={handleOpenChange}
      label={bundle.title}
      className="max-h-[85vh] w-[min(460px,90vw)] space-y-4 overflow-y-auto p-6"
    >
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-fg">{bundle.title}</h2>
        <p className="text-xs text-fg-2">{bundle.text}</p>
      </div>
      <ul className="space-y-2">
        {parts.map((part) => {
          return <MlxBundlePartRow key={part.pinned.path} part={part} />
        })}
      </ul>
      <p className="text-xxs text-fg-2">{bundle.note}</p>
      {!hasAll && (
        <Switch
          label="I have read the licenses"
          checked={license.value}
          onCheckedChange={license.set}
        />
      )}
      <ModalActions
        confirmLabel={confirmLabel}
        disabled={!hasAll && !license.value}
        loading={adding.isRunning}
        onCancel={props.onClose}
        onConfirm={adding.run}
      />
    </Modal>
  )
}
