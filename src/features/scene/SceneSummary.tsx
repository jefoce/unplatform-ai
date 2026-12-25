'use client'

import { CLIP_SIZES, clipFrames, OUTPUT_TITLES } from '@/core/scene/clip'
import { InlineErrorSlot } from '@/features/shared/InlineErrorSlot'

import { useSceneStore } from './scene-store'
import { useVoiceWork } from './voice-work'

interface SceneSummaryProps {
  isRendering: boolean

  /** Frames drawn so far. */
  done: number
}

/** Name, size and length of the result. During a render it counts the frames. */
export function SceneSummary(props: SceneSummaryProps) {
  const { isRendering, done } = props

  const format = useSceneStore((state) => {
    return state.document.format
  })

  const output = useSceneStore((state) => {
    return state.output
  })

  const title = useSceneStore((state) => {
    return state.title
  })

  const isVoicePending = useVoiceWork((state) => {
    return state.pending > 0
  })

  const { width, height } = CLIP_SIZES[format.aspect]
  const isStill = format.mode === 'still'
  const length = isStill ? 'One shot' : `${String(format.seconds)} s`

  let text = [
    title ?? 'New scene',
    `${String(width)} × ${String(height)} px`,
    length,
    OUTPUT_TITLES[output],
  ].join(' · ')

  if (isVoicePending) {
    text = 'Working on the voice. You can save in a moment'
  }

  if (isRendering && done > 0) {
    text = `Rendering ${String(done)} of ${String(clipFrames(format))} frames`
  }

  return <InlineErrorSlot message={null} fallback={text} />
}
