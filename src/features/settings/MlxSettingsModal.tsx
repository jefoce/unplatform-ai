'use client'

import { useState } from 'react'

import { bundleOf } from '@/core/mlx/bundles'
import { type MlxLoadBits, type MlxModelView, UNKNOWN_BASE } from '@/core/mlx/installed-model'
import { NO_SETTINGS } from '@/core/mlx/run-settings'
import { editMlxModel } from '@/lib/api/mlx'
import { Modal } from '@/ui/Modal'
import { ModalActions } from '@/ui/ModalActions'

import { MlxAddOnFields } from './MlxAddOnFields'
import { MlxBundleButton } from './MlxBundleButton'
import { MlxNameFields } from './MlxNameFields'
import { MlxPrecisionField } from './MlxPrecisionField'
import { MlxPresetSettings } from './MlxPresetSettings'
import { MlxResolutionList } from './MlxResolutionList'
import { MlxRunAsField } from './MlxRunAsField'
import type { RunMlxAction } from './use-mlx'

interface MlxSettingsModalProps {
  model: MlxModelView
  loras: readonly MlxModelView[]
  memoryLimitBytes: number
  onClose: () => void
  onRun: RunMlxAction
}

/** Name, icon, run settings and extra resolutions of one model. */
export function MlxSettingsModal(props: MlxSettingsModalProps) {
  const { model } = props
  const [name, setName] = useState(model.name)
  const [icon, setIcon] = useState(model.icon)
  const [settings, setSettings] = useState(model.settings)
  const [resolutions, setResolutions] = useState([...model.resolutions])
  const [loadBits, setLoadBits] = useState<MlxLoadBits | null>(model.loadBits)
  const [base, setBase] = useState(model.base)
  const isKnown = base !== UNKNOWN_BASE

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      props.onClose()
    }
  }

  // Another model has other settings and sizes, so the old ones would not fit.
  const handleBaseChange = (next: string) => {
    setBase(next)
    setSettings(NO_SETTINGS)
    setResolutions([])
  }

  const handleSave = () => {
    void props
      .onRun(() => {
        return editMlxModel(model.id, { name, icon, base, settings, resolutions, loadBits })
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
      label="Model settings"
      className="max-h-[85vh] w-[min(460px,90vw)] space-y-4 overflow-y-auto p-6"
    >
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-fg">Model settings</h2>
        <p className="truncate text-xxs text-fg-2">{model.repoId}</p>
      </div>
      <MlxNameFields name={name} icon={icon} onNameChange={setName} onIconChange={setIcon} />
      {model.isUnverified && <MlxRunAsField value={base} onChange={handleBaseChange} />}
      {model.kind === 'image' && <MlxPrecisionField value={loadBits} onChange={setLoadBits} />}
      <MlxPresetSettings
        base={base}
        settings={settings}
        inherited={NO_SETTINGS}
        onChange={setSettings}
      />
      <MlxAddOnFields
        model={model}
        loras={props.loras}
        settings={settings}
        onChange={setSettings}
      />
      {isKnown && bundleOf(base)?.isIncluded === true && (
        <MlxBundleButton model={model} loras={props.loras} isBusy={false} onRun={props.onRun} />
      )}
      {isKnown && (
        <MlxResolutionList
          model={{ ...model, base }}
          sizes={resolutions}
          memoryLimitBytes={props.memoryLimitBytes}
          onChange={setResolutions}
        />
      )}
      <ModalActions
        confirmLabel="Save"
        disabled={name.trim() === ''}
        onCancel={props.onClose}
        onConfirm={handleSave}
      />
    </Modal>
  )
}
