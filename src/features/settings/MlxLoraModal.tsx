'use client'

import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { addMlxLora } from '@/lib/api/mlx'
import { useAsyncAction } from '@/lib/use-async-action'
import { Modal } from '@/ui/Modal'
import { ModalActions } from '@/ui/ModalActions'

import { MlxLinkField } from './MlxLinkField'
import { MlxLoraFile } from './MlxLoraFile'
import { MlxPopularLoras } from './MlxPopularLoras'
import { MlxTermsBox } from './MlxTermsBox'
import type { RunMlxAction } from './use-mlx'
import { useMlxLora } from './use-mlx-lora'
import { addLabel, gatedRepoOf, useMlxTerms } from './use-mlx-terms'

interface MlxLoraModalProps {
  model: MlxModelView
  loras: readonly MlxModelView[]
  onClose: () => void
  onRun: RunMlxAction
}

/** Finds a LoRA on Civitai or Hugging Face and downloads one file of it. */
export function MlxLoraModal(props: MlxLoraModalProps) {
  const { model } = props
  const draft = useMlxLora(model.base)
  const { check, file } = draft
  const terms = useMlxTerms(gatedRepoOf(check))

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      props.onClose()
    }
  }

  const handleCheck = () => {
    void draft.run(draft.link, null)
  }

  const adding = useAsyncAction(async () => {
    if (isNil(file)) {
      return
    }

    const { link, name, license } = draft
    const { path, revision } = file
    const body = { link, path, name, revision, hasAcceptedLicense: license.value }

    const isDone = await props.onRun(async () => {
      await terms.agree()

      return addMlxLora(model.id, body)
    })

    if (isDone) {
      props.onClose()
    }
  })

  return (
    <Modal
      open
      onOpenChange={handleOpenChange}
      label="Add LoRA"
      className="max-h-[85vh] w-[min(520px,90vw)] space-y-4 overflow-y-auto p-6"
    >
      <h2 className="text-sm font-semibold text-fg">Add LoRA to {model.name}</h2>
      <MlxPopularLoras base={model.base} installed={props.loras} onSelect={draft.selectRecipe} />
      <MlxLinkField
        label="Civitai or Hugging Face link"
        link={draft.link}
        hint="a LoRA made for this model"
        placeholder="civitai.com/models/123456"
        error={draft.error}
        isChecking={draft.isChecking}
        onChange={draft.reset}
        onCheck={handleCheck}
      />
      {!isNil(check) && !isNil(file) && (
        <MlxLoraFile
          check={check}
          file={file}
          name={draft.name}
          hasAcceptedLicense={draft.license.value}
          onSelect={draft.selectPath}
          onNameChange={draft.setName}
          onLicenseChange={draft.license.set}
        />
      )}
      <MlxTermsBox terms={terms} />
      <ModalActions
        confirmLabel={addLabel(terms.confirmLabel, adding.isRunning)}
        disabled={!draft.canAdd || !terms.isReady}
        loading={adding.isRunning}
        onCancel={props.onClose}
        onConfirm={adding.run}
      />
    </Modal>
  )
}
