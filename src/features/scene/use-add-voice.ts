'use client'

import { isEmpty } from 'lodash-es'

import type { VoiceLine } from '@/core/scene/voice-line'
import type { UploadItem } from '@/core/schemas/upload-item'
import { missingModelIdsOf } from '@/core/tools/tool-types'
import { missingModelBodyOf } from '@/features/tools/open-missing-models'
import {
  type ToolModelDownload,
  useToolModelDownload,
} from '@/features/tools/use-tool-model-download'
import { createVoice } from '@/lib/api/scene'
import { toastError } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'

import { addVoice, type PickedVoice } from './voice-actions'
import { openVoiceSession, type VoiceSession } from './voice-work'

interface AddVoiceState {
  isBusy: boolean
  download: ToolModelDownload
  addFile: (objectId: string, upload: UploadItem) => void
  addLine: (objectId: string, line: VoiceLine) => void
}

type PickVoice = () => Promise<PickedVoice>

/** `session` is the scene that was open at the click, also after a model download. */
interface SpeakParams {
  session: VoiceSession
  objectId: string
  pick: PickVoice

  /** Runs again after the missing models are there. */
  onReady: () => void
}

/** Turns a voice file or a typed line into mouth movement. The first time it offers the models. */
export function useAddVoice(): AddVoiceState {
  const download = useToolModelDownload()

  const adding = useAsyncAction(async (params: SpeakParams) => {
    const { onReady, ...work } = params

    try {
      await addVoice(work)
    } catch (error) {
      const missingIds = missingModelIdsOf(missingModelBodyOf(error))

      if (isEmpty(missingIds)) {
        toastError(error)

        return
      }

      download.openFor(missingIds, onReady)
    }
  })

  function start(work: Omit<SpeakParams, 'onReady'>): void {
    const handleReady = () => {
      start(work)
    }

    void adding.run({ ...work, onReady: handleReady })
  }

  const addFile = (objectId: string, upload: UploadItem) => {
    const pick = () => {
      return Promise.resolve({ upload })
    }

    start({ session: openVoiceSession(), objectId, pick })
  }

  const addLine = (objectId: string, line: VoiceLine) => {
    const pick = async () => {
      return { upload: await createVoice(line), line }
    }

    start({ session: openVoiceSession(), objectId, pick })
  }

  return { isBusy: adding.isRunning, download, addFile, addLine }
}
