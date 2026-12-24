'use client'

import { ImagePlus } from 'lucide-react'

import { focusGenerator } from '@/features/generator/focus-generator'
import { addReferenceToActiveBar } from '@/features/image-generator/add-reference-to-active-bar'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import { viewerCloser } from '@/features/viewers/close-viewers'
import type { HistoryItem } from '@/lib/feed/output-items'
import { useAsyncAction } from '@/lib/use-async-action'

interface ReferenceButtonProps {
  item: HistoryItem
}

/** Adds a saved output or finished video to the draft for its workspace. */
export function ReferenceButton(props: ReferenceButtonProps) {
  const { item } = props

  const apply = useAsyncAction(async () => {
    const closeViewer = viewerCloser()
    const outcome = await addReferenceToActiveBar(item)

    if (outcome === 'added' && closeViewer()) {
      focusGenerator()
    }
  })

  return (
    <button
      type="button"
      disabled={apply.isRunning}
      onClick={apply.run}
      className={STAGE_PILL_CLASSES}
    >
      <ImagePlus size={16} aria-hidden />
      Reference
    </button>
  )
}
