'use client'

import type { Speech } from '@/core/scene/speech'
import { cn } from '@/lib/cn'

import { openTab } from './scene-actions'
import { useVoiceDrag } from './use-voice-drag'
import { useVoicePeaks } from './use-voice-peaks'
import { VoiceWave } from './VoiceWave'

interface VoiceLaneProps {
  objectId: string
  speech: Speech
  clipSeconds: number
}

function handleOpen(): void {
  openTab('face')
}

/**
 * The voice as one track. A short one is dragged to its moment. A long one slides
 * under the clip, so the part inside the lane is what is heard.
 */
export function VoiceLane(props: VoiceLaneProps) {
  const { objectId, speech, clipSeconds } = props
  const { length } = speech
  const peaks = useVoicePeaks(speech)
  const { offset, isMoving, handlers } = useVoiceDrag({ objectId, speech, clipSeconds })

  return (
    <div className="flex h-5 items-center gap-2">
      <button
        type="button"
        onClick={handleOpen}
        className="w-11 shrink-0 rounded-chip text-left text-xxs font-medium text-fg-3 transition hover:text-fg focus-visible:text-fg"
      >
        Voice
      </button>
      <div className="relative mx-2 h-4 min-w-0 flex-1 overflow-hidden rounded-chip bg-hover">
        <div
          role="slider"
          tabIndex={0}
          aria-label="Place of the voice"
          aria-valuenow={Math.round(offset * 10) / 10}
          aria-valuetext={`${offset.toFixed(1)} s`}
          {...handlers}
          style={{
            left: `${String((offset / clipSeconds) * 100)}%`,
            width: `${String((length / clipSeconds) * 100)}%`,
          }}
          className={cn(
            'absolute inset-y-0 cursor-grab touch-none rounded-chip bg-accent/20 text-accent transition-colors hover:bg-accent/30 focus-visible:bg-accent/30 active:cursor-grabbing',
            isMoving && 'opacity-60',
          )}
        >
          <VoiceWave peaks={peaks} />
        </div>
      </div>
    </div>
  )
}
