'use client'

import { type ComponentProps, useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import { useSWRConfig } from 'swr'

import { SPLIT_INFO } from '@/core/editor/split-kinds'
import type { SoundTarget } from '@/core/sound-mix/api'
import { isPlainMix, MIX_SPLIT, type SoundMix } from '@/core/sound-mix/mix'
import type { DownloadDialog } from '@/features/models/DownloadDialog'
import { useModelDownload } from '@/features/models/use-model-download'

import { saveSound } from './save-sound'
import { useSoundPreview } from './use-sound-preview'

const { modelId } = SPLIT_INFO[MIX_SPLIT]

/** What goes on once the model is there. */
type SoundAction = 'listen' | 'save'

interface SoundActionsParams {
  target: SoundTarget
  stageIds: readonly string[]
  mix: SoundMix
}

interface SoundActions {
  isReady: boolean
  isListening: boolean
  handleListen: () => void
  handleSave: () => void
  dialog: ComponentProps<typeof DownloadDialog>
}

/** Listen and save. Both ask for the model first when it is not on this computer. */
export function useSoundActions(params: SoundActionsParams): SoundActions {
  const { target, stageIds, mix } = params
  const [asked, setAsked] = useState<SoundAction | null>(null)
  const { models, start, cancel } = useModelDownload()
  const { mutate } = useSWRConfig()
  const preview = useSoundPreview({ target, stageIds, mix })

  const model =
    models.find((entry) => {
      return entry.id === modelId
    }) ?? null

  const isInstalled = model?.state === 'installed'

  const runAction = (action: SoundAction | null) => {
    if (action === 'listen') {
      void preview.listen()
    }

    if (action === 'save') {
      preview.stop()
      void saveSound({ target, mix, mutate })
    }
  }

  const handleListen = () => {
    if (preview.isListening) {
      preview.stop()
    } else if (isInstalled) {
      runAction('listen')
    } else {
      setAsked('listen')
    }
  }

  const handleSave = () => {
    // Bringing the original back needs no model.
    if (isInstalled || isPlainMix(mix)) {
      runAction('save')
    } else {
      setAsked('save')
    }
  }

  const handleReady = () => {
    runAction(asked)
  }

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      setAsked(null)
    }
  }

  return {
    isReady: !isEmpty(models),
    isListening: preview.isListening,
    handleListen,
    handleSave,
    dialog: {
      model,
      isOpen: !isNil(asked),
      onOpenChange: handleOpenChange,
      onReady: handleReady,
      onStart: start,
      onCancel: cancel,
    },
  }
}
