'use client'

import { useState } from 'react'
import { isEqual } from 'lodash-es'

import type { SoundTarget } from '@/core/sound-mix/api'
import { isPlainMix, MIX_PARTS, PLAIN_MIX, type SoundMix } from '@/core/sound-mix/mix'
import { DownloadDialog } from '@/features/models/DownloadDialog'

import { soundTargetKey } from './run-sound-job'
import { SoundFooter } from './SoundFooter'
import { SoundPartSlider } from './SoundPartSlider'
import { useSoundActions } from './use-sound-actions'

interface SoundFormProps {
  target: SoundTarget
  stageIds: readonly string[]

  /** Mix that is saved now. */
  saved: SoundMix
}

function noteOf(saved: SoundMix): string {
  if (isPlainMix(saved)) {
    return 'Saves in this version and keeps the original. The first listen or save takes longest'
  }

  return 'The original sound is kept. Reset and save to bring it back'
}

/** One slider per part. Asks for the model first when it is not on this computer. */
export function SoundForm(props: SoundFormProps) {
  const { target, stageIds, saved } = props
  const [mix, setMix] = useState<SoundMix>(saved)
  const actions = useSoundActions({ target, stageIds, mix })
  const isPlain = isPlainMix(mix)

  const handlePart = (index: number, value: number) => {
    setMix((current) => {
      return current.with(index, value)
    })
  }

  const handleReset = () => {
    setMix(PLAIN_MIX)
  }

  return (
    <>
      <div className="flex flex-col gap-1.5">
        {MIX_PARTS.map((part, index) => {
          return (
            <SoundPartSlider
              key={part}
              index={index}
              label={part}
              value={mix[index] ?? 1}
              onChange={handlePart}
            />
          )
        })}
      </div>
      <p className="text-xxs text-fg-3">{noteOf(saved)}</p>
      <SoundFooter
        targetKey={soundTargetKey(target)}
        canReset={!isPlain}
        canSave={!isEqual(mix, saved) && actions.isReady}
        isListening={actions.isListening}
        onListen={actions.handleListen}
        onReset={handleReset}
        onSave={actions.handleSave}
      />
      <DownloadDialog {...actions.dialog} />
    </>
  )
}
