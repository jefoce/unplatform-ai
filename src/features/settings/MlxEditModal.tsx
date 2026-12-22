'use client'

import { useState } from 'react'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { editMlxModel } from '@/lib/api/mlx'
import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

import { MlxNameFields } from './MlxNameFields'
import type { RunMlxAction } from './use-mlx'

interface MlxEditModalProps {
  model: MlxModelView
  onClose: () => void
  onRun: RunMlxAction
}

/** Renames a model or changes its icon. Finished images keep the old name. */
export function MlxEditModal(props: MlxEditModalProps) {
  const { model } = props
  const [name, setName] = useState(model.name)
  const [icon, setIcon] = useState(model.icon)

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      props.onClose()
    }
  }

  const handleSave = () => {
    void props
      .onRun(() => {
        return editMlxModel(model.id, { name, icon })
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
      label="Edit model"
      className="w-[min(440px,90vw)] space-y-4 p-6"
    >
      <h2 className="text-sm font-semibold text-fg">Edit model</h2>
      <p className="truncate text-xxs text-fg-2">{model.repoId}</p>
      <MlxNameFields name={name} icon={icon} onNameChange={setName} onIconChange={setIcon} />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={props.onClose}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" disabled={name.trim() === ''} onClick={handleSave}>
          Save
        </Button>
      </div>
    </Modal>
  )
}
