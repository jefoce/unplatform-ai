'use client'

import {
  DRAG_TRACE_KEY,
  isDragTraceEnabled,
  useDragTraceStore,
} from '@/features/media-picker/drag-trace'

/**
 * Last drag events, shown in development when the debug drag flag is set.
 */
export function MaskDragTrace() {
  const entries = useDragTraceStore((state) => {
    return state.entries
  })

  if (!isDragTraceEnabled() || entries.length === 0) {
    return null
  }

  return (
    <div
      data-mask-drag-trace
      className="pointer-events-none fixed bottom-3 left-3 z-50 max-w-80 rounded-lg bg-black/80 p-2 font-mono text-xxs text-white"
    >
      <p className="font-semibold">{DRAG_TRACE_KEY}=true</p>
      {entries.map((entry) => {
        let types = 'no types'

        if (entry.types.length > 0) {
          types = entry.types.join(', ')
        }

        return (
          <p key={entry.id}>
            {entry.name}: {types}
          </p>
        )
      })}
    </div>
  )
}
