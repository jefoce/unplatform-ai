'use client'

import { isEmpty } from 'lodash-es'
import { Activity, Music2, Scissors } from 'lucide-react'

import type { EditorClip } from '@/core/editor/types'
import { toastError } from '@/lib/notify'
import { useAsyncAction } from '@/lib/use-async-action'
import { Chip } from '@/ui/Chip'
import { Spinner } from '@/ui/Spinner'

import { clearBeats, cutPauses, detachSound, markBeats } from '../sound-commands'

interface SoundActionsProps {
  clip: EditorClip
}

/** What the editor can do with the sound by listening to it. */
export function SoundActions(props: SoundActionsProps) {
  const { clip } = props
  const beats = useAsyncAction(markBeats)
  const pauses = useAsyncAction(cutPauses)
  const isRunning = beats.isRunning || pauses.isRunning
  const hasBeats = !isEmpty(clip.beats)

  const handleBeats = () => {
    beats.run(clip).catch(toastError)
  }

  const handlePauses = () => {
    pauses.run(clip).catch(toastError)
  }

  const handleDetach = () => {
    detachSound(clip.id)
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!hasBeats && (
        <Chip disabled={isRunning} onClick={handleBeats} data-find-beats>
          <Activity size={12} aria-hidden />
          Find beats
        </Chip>
      )}
      {hasBeats && (
        <Chip onClick={clearBeats} data-clear-beats>
          <Activity size={12} className="text-accent" aria-hidden />
          Hide beats
        </Chip>
      )}
      <Chip disabled={isRunning} onClick={handlePauses} data-cut-pauses>
        <Scissors size={12} aria-hidden />
        Remove pauses
      </Chip>
      {clip.kind === 'video' && (
        <Chip onClick={handleDetach} data-detach-audio>
          <Music2 size={12} aria-hidden />
          Detach audio
        </Chip>
      )}
      {isRunning && <Spinner size={12} />}
    </div>
  )
}
