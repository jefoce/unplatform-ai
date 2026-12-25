'use client'

import { isNil } from 'lodash-es'
import { Headphones, Square } from 'lucide-react'

import { Button } from '@/ui/Button'
import { ProgressBar } from '@/ui/ProgressBar'

import { stopSoundRun, useSoundRunStore } from './sound-run-store'

interface SoundFooterProps {
  targetKey: string
  canReset: boolean
  canSave: boolean
  isListening: boolean
  onListen: () => void
  onReset: () => void
  onSave: () => void
}

/** Listen, Reset and Save, or the progress of the work in their place. */
export function SoundFooter(props: SoundFooterProps) {
  const { targetKey, canReset, canSave, isListening } = props

  const run = useSoundRunStore((state) => {
    return state.run
  })

  if (run?.key === targetKey) {
    const percent = Math.round(run.percent)

    return (
      <div data-sound-progress className="flex h-9 items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs text-fg-2 tabular-nums">
            {run.label} {percent}%
          </span>
          <ProgressBar value={run.percent / 100} label={run.label} />
        </div>
        <Button size="sm" onClick={stopSoundRun}>
          Cancel
        </Button>
      </div>
    )
  }

  const ListenIcon = isListening ? Square : Headphones
  const listenLabel = isListening ? 'Stop' : 'Listen'

  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="soft"
        className="mr-auto"
        disabled={!isNil(run)}
        onClick={props.onListen}
        data-sound-listen={isListening}
      >
        <ListenIcon size={13} aria-hidden />
        {listenLabel}
      </Button>
      <Button size="sm" variant="ghost" disabled={!canReset} onClick={props.onReset}>
        Reset
      </Button>
      <Button
        size="sm"
        variant="primary"
        disabled={!canSave || !isNil(run)}
        onClick={props.onSave}
        data-sound-save
      >
        Save
      </Button>
    </div>
  )
}
