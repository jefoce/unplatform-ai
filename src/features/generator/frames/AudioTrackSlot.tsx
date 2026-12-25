'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import { isNonEmptyString } from '@/core/guards'
import { getPreset } from '@/core/presets'
import { pickerAnchor, registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import { extensionsFromLimits, openMediaPicker } from '@/features/media-picker/picker/store'

import { useGeneratorStore } from '../store/store'
import { AudioTrackEmpty } from './AudioTrackEmpty'
import { AudioTrackFile } from './AudioTrackFile'

/** One audio track the clip is made to. Absent for a model that takes none with frames. */
export function AudioTrackSlot() {
  const boxRef = useRef<HTMLDivElement>(null)

  const { tab, presetId, trackId, uploadsById, duration, setAudioTrack } = useGeneratorStore(
    useShallow((state) => {
      return {
        tab: state.tab,
        presetId: state.presetId,
        trackId: state.frames.audio,
        uploadsById: state.uploadsById,
        duration: state.duration,
        setAudioTrack: state.setAudioTrack,
      }
    }),
  )

  const preset = getPreset(presetId)
  const isShown = tab === 'frames' && preset.frames.audio === true

  useEffect(() => {
    if (!isShown || isNil(boxRef.current)) {
      return
    }

    return registerPickerAnchor('audio-track', boxRef.current)
  }, [isShown])

  if (!isShown) {
    return null
  }

  const hasTrack = isNonEmptyString(trackId)
  const upload = uploadsById[trackId ?? '']
  const isReady = !isNil(upload) && upload.missing !== true

  const handlePick = () => {
    openMediaPicker({
      openerKey: 'frame:audio',
      kinds: ['audio'],
      extensions: extensionsFromLimits(preset.referenceLimits),
      anchor: pickerAnchor('audio-track'),
      mode: { kind: 'pick', onPick: setAudioTrack },
    })
  }

  const handleRemove = () => {
    setAudioTrack(null)
  }

  return (
    <div ref={boxRef} data-audio-track className="mb-4">
      {isReady && <AudioTrackFile upload={upload} clipSec={duration} onRemove={handleRemove} />}
      {!isReady && <AudioTrackEmpty isMissing={hasTrack} onPick={handlePick} />}
    </div>
  )
}
