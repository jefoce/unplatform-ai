'use client'

import { isNil } from 'lodash-es'
import type { ChangeEvent } from 'react'

import { Button } from '@/ui/Button'
import { Field } from '@/ui/form/Field'
import { Input } from '@/ui/form/Input'
import { Switch } from '@/ui/form/Switch'
import { Modal } from '@/ui/Modal'

import { MlxCheckDetails } from './MlxCheckDetails'
import { MlxNameFields } from './MlxNameFields'
import { MlxRecommendedList } from './MlxRecommendedList'
import type { RunMlxAction } from './use-mlx'
import { useMlxAdd } from './use-mlx-add'

interface MlxAddModalProps {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  onRun: RunMlxAction
}

/** Checks a Hugging Face link, then names the model and starts the download. */
export function MlxAddModal(props: MlxAddModalProps) {
  const draft = useMlxAdd(props.onRun)
  const { check, match } = draft

  const handleLinkChange = (event: ChangeEvent<HTMLInputElement>) => {
    draft.reset(event.target.value)
  }

  const handleCheck = () => {
    draft.select(draft.link)
  }

  const handleClose = () => {
    props.onOpenChange(false)
  }

  const handleAdd = () => {
    void draft.add().then((isDone) => {
      if (isDone) {
        handleClose()
      }
    })
  }

  return (
    <Modal
      open={props.isOpen}
      onOpenChange={props.onOpenChange}
      label="Add model"
      className="w-[min(520px,90vw)] space-y-4 overflow-y-auto p-6"
    >
      <h2 className="text-sm font-semibold text-fg">Add model</h2>
      <MlxRecommendedList selected={draft.link} onSelect={draft.select} />
      <Field
        label="Hugging Face link"
        hint="any model already converted to MLX"
        error={draft.error}
        trailing={
          <Button
            size="sm"
            variant="soft"
            className="h-9"
            disabled={draft.link.trim() === ''}
            loading={draft.isChecking}
            onClick={handleCheck}
          >
            Check
          </Button>
        }
      >
        <Input
          value={draft.link}
          placeholder="huggingface.co/owner/model"
          spellCheck={false}
          onChange={handleLinkChange}
        />
      </Field>
      {draft.isAllowed && !isNil(check) && !isNil(match) && (
        <>
          <MlxCheckDetails check={check} match={match} />
          <MlxNameFields
            name={draft.name}
            icon={draft.icon}
            onNameChange={draft.setName}
            onIconChange={draft.setIcon}
          />
          <Switch
            label="I have read the license"
            checked={draft.license.value}
            onCheckedChange={draft.license.set}
          />
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={handleClose}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" disabled={!draft.canAdd} onClick={handleAdd}>
          Download
        </Button>
      </div>
    </Modal>
  )
}
