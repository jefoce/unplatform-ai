'use client'

import { isEmpty, isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { LORA_RECIPES } from '@/core/mlx/lora-recipes'
import { addMlxLora } from '@/lib/api/mlx'
import { Modal } from '@/ui/Modal'
import { ModalActions } from '@/ui/ModalActions'

import { MlxLinkField } from './MlxLinkField'
import { MlxLoraFile } from './MlxLoraFile'
import { MlxRecipeChip } from './MlxRecipeChip'
import type { RunMlxAction } from './use-mlx'
import { useMlxLora } from './use-mlx-lora'

interface MlxLoraModalProps {
  model: MlxModelView
  onClose: () => void
  onRun: RunMlxAction
}

/** Finds a LoRA on Hugging Face and downloads one file of it. */
export function MlxLoraModal(props: MlxLoraModalProps) {
  const { model } = props
  const draft = useMlxLora()
  const { check, file } = draft

  const recipes = LORA_RECIPES.filter((recipe) => {
    return recipe.bases.includes(model.base.toLowerCase())
  })

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      props.onClose()
    }
  }

  const handleCheck = () => {
    void draft.run(draft.link, null)
  }

  const handleAdd = () => {
    if (isNil(check)) {
      return
    }

    const { link, path, name, license } = draft
    const body = { link, path, name, revision: check.revision, hasAcceptedLicense: license.value }

    void props
      .onRun(() => {
        return addMlxLora(model.id, body)
      })
      .then((isDone) => {
        if (isDone) {
          props.onClose()
        }
      })
  }

  return (
    <Modal
      open
      onOpenChange={handleOpenChange}
      label="Add LoRA"
      className="max-h-[85vh] w-[min(520px,90vw)] space-y-4 overflow-y-auto p-6"
    >
      <h2 className="text-sm font-semibold text-fg">Add LoRA to {model.name}</h2>
      {!isEmpty(recipes) && (
        <div className="flex flex-wrap gap-1.5">
          {recipes.map((recipe) => {
            return <MlxRecipeChip key={recipe.path} recipe={recipe} onSelect={draft.selectRecipe} />
          })}
        </div>
      )}
      <MlxLinkField
        link={draft.link}
        hint="a LoRA made for this model"
        placeholder="huggingface.co/owner/lora"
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
      <ModalActions
        confirmLabel="Download"
        disabled={!draft.canAdd}
        onCancel={props.onClose}
        onConfirm={handleAdd}
      />
    </Modal>
  )
}
