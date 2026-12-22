'use client'

import { useState } from 'react'

import {
  MLX_LOAD_BITS,
  type MlxLoadBits,
  type MlxModelView,
  UNKNOWN_BASE,
} from '@/core/mlx/installed-model'
import { NO_SETTINGS } from '@/core/mlx/run-settings'
import { editMlxModel } from '@/lib/api/mlx'
import { Modal } from '@/ui/Modal'
import { ModalActions } from '@/ui/ModalActions'

import { MlxChoiceField } from './MlxChoiceField'
import { MlxPresetSettings } from './MlxPresetSettings'
import { MlxResolutionList } from './MlxResolutionList'
import { MlxRunAsField } from './MlxRunAsField'
import type { RunMlxAction } from './use-mlx'

const AS_STORED = 'stored'

const BITS_LABELS = {
  [AS_STORED]: 'As downloaded',
  ...Object.fromEntries(
    MLX_LOAD_BITS.map((bits) => {
      return [String(bits), `${bits} bit`]
    }),
  ),
}

interface MlxSettingsModalProps {
  model: MlxModelView
  memoryLimitBytes: number
  onClose: () => void
  onRun: RunMlxAction
}

/** How a model runs unless a preset says otherwise, and its extra resolutions. */
export function MlxSettingsModal(props: MlxSettingsModalProps) {
  const { model } = props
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

  const handleBitsChange = (value: string) => {
    setLoadBits(
      MLX_LOAD_BITS.find((bits) => {
        return String(bits) === value
      }) ?? null,
    )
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
        return editMlxModel(model.id, { base, settings, resolutions, loadBits })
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
        <h2 className="text-sm font-semibold text-fg">Settings for {model.name}</h2>
        <p className="text-xxs text-fg-2">Used for every run. A preset can change them.</p>
      </div>
      {model.isUnverified && <MlxRunAsField value={base} onChange={handleBaseChange} />}
      {model.kind === 'image' && (
        <MlxChoiceField
          label="Precision while loading"
          options={Object.keys(BITS_LABELS)}
          labels={BITS_LABELS}
          value={String(loadBits ?? AS_STORED)}
          onChange={handleBitsChange}
        />
      )}
      <MlxPresetSettings
        base={base}
        settings={settings}
        inherited={NO_SETTINGS}
        onChange={setSettings}
      />
      {isKnown && (
        <MlxResolutionList
          model={{ ...model, base }}
          sizes={resolutions}
          memoryLimitBytes={props.memoryLimitBytes}
          onChange={setResolutions}
        />
      )}
      <ModalActions confirmLabel="Save" onCancel={props.onClose} onConfirm={handleSave} />
    </Modal>
  )
}
