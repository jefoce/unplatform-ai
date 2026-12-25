'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { SoundTarget } from '@/core/sound-mix/api'
import { fetchSoundMix } from '@/lib/api/sound-mix'
import { Spinner } from '@/ui/Spinner'

import { TOOL_PANEL_CLASSES } from '../panel-layout'
import { soundTargetKey } from './run-sound-job'
import { SOUND_MIX_KEY } from './save-sound'
import { SOUND_ITEM } from './sound-panel-item'
import { SoundForm } from './SoundForm'

interface SoundPanelProps {
  target: SoundTarget

  /** Players that can show the file, the most likely first. */
  stageIds: readonly string[]
}

/** How loud voice, music and effects of the file on screen are. */
export function SoundPanel(props: SoundPanelProps) {
  const { target } = props
  const key = soundTargetKey(target)

  const { data, error } = useSWR(
    [SOUND_MIX_KEY, key],
    () => {
      return fetchSoundMix(target)
    },
    { revalidateOnFocus: false, shouldRetryOnError: false },
  )

  return (
    <div data-sound-panel className={TOOL_PANEL_CLASSES}>
      <p className="text-xxs font-medium text-fg-3">{SOUND_ITEM.label}</p>
      {isNil(data) && isNil(error) && (
        <div className="flex h-20 items-center justify-center">
          <Spinner size={16} />
        </div>
      )}
      {isNil(data) && !isNil(error) && (
        <p className="text-xs text-danger">Could not read this file</p>
      )}
      {data?.hasAudio === false && <p className="text-xs text-fg-2">This file has no sound</p>}
      {data?.hasAudio === true && (
        <SoundForm
          key={`${key}:${data.mix.join()}`}
          target={target}
          stageIds={props.stageIds}
          saved={data.mix}
        />
      )}
    </div>
  )
}
