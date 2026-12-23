'use client'

import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { Switch } from '@/ui/form/Switch'
import { Modal } from '@/ui/Modal'
import { ModalActions } from '@/ui/ModalActions'

import { MlxCheckDetails } from './MlxCheckDetails'
import { MlxLinkField } from './MlxLinkField'
import { MlxNameFields } from './MlxNameFields'
import { MlxRecommendedList } from './MlxRecommendedList'
import { MlxTermsBox } from './MlxTermsBox'
import { MlxUnprovenDetails } from './MlxUnprovenDetails'
import type { RunMlxAction } from './use-mlx'
import { useMlxAdd } from './use-mlx-add'
import { gatedRepoOf, useMlxTerms } from './use-mlx-terms'

interface MlxAddModalProps {
  isOpen: boolean
  installed: readonly MlxModelView[]
  onOpenChange: (isOpen: boolean) => void
  onRun: RunMlxAction
}

/** Checks a Hugging Face link, then names the model and starts the download. */
export function MlxAddModal(props: MlxAddModalProps) {
  const draft = useMlxAdd(props.onRun)
  const { check, match } = draft
  const terms = useMlxTerms(gatedRepoOf(check))

  const handleCheck = () => {
    draft.select(draft.link)
  }

  const handleClose = () => {
    props.onOpenChange(false)
  }

  const handleAdd = () => {
    void draft.add(terms.agree).then((isDone) => {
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
      className="max-h-[85vh] w-[min(520px,90vw)] space-y-4 overflow-y-auto p-6"
    >
      <h2 className="text-sm font-semibold text-fg">Add model</h2>
      <MlxRecommendedList
        selected={draft.link}
        installed={props.installed}
        onSelect={draft.select}
      />
      <MlxLinkField
        label="Hugging Face link"
        link={draft.link}
        hint="any image or video model"
        placeholder="huggingface.co/owner/model"
        error={draft.error}
        isChecking={draft.isChecking}
        onChange={draft.reset}
        onCheck={handleCheck}
      />
      {draft.isAllowed && !isNil(check) && (
        <>
          {draft.isProven && !isNil(match) && <MlxCheckDetails check={check} match={match} />}
          {!draft.isProven && (
            <MlxUnprovenDetails check={check} runAs={draft.runAs} onRunAsChange={draft.setRunAs} />
          )}
          <MlxNameFields
            name={draft.name}
            icon={draft.icon}
            onNameChange={draft.setName}
            onIconChange={draft.setIcon}
          />
          <MlxTermsBox terms={terms} />
          <Switch
            label="I have read the license"
            checked={draft.license.value}
            onCheckedChange={draft.license.set}
          />
        </>
      )}
      <ModalActions
        confirmLabel={terms.confirmLabel}
        disabled={!draft.canAdd || !terms.isReady}
        onCancel={handleClose}
        onConfirm={handleAdd}
      />
    </Modal>
  )
}
