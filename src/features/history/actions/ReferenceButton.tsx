'use client'

import { ImagePlus } from 'lucide-react'

import { focusGenerator } from '@/features/generator/focus-generator'
import { addReferenceToActiveBar } from '@/features/image-generator/add-reference-to-active-bar'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import type { HistoryItem } from '@/lib/feed/output-items'
import { useAsyncAction } from '@/lib/use-async-action'

interface ReferenceButtonProps {
  item: HistoryItem
}

/** Adds a saved output or finished video to the draft for its workspace. */
export function ReferenceButton(props: ReferenceButtonProps) {
  const { item } = props

  const apply = useAsyncAction(async () => {
    const isApplied = await addReferenceToActiveBar(item)

    if (!isApplied) {
      return
    }

    useHistoryViewerStore.getState().close()
    focusGenerator()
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
