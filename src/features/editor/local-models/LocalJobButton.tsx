'use client'

import { useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import type { LucideIcon } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'

import { DownloadDialog } from '@/features/models/DownloadDialog'
import { useModelDownload } from '@/features/models/use-model-download'
import { Button } from '@/ui/Button'
import { ProgressBar } from '@/ui/ProgressBar'
import { Spinner } from '@/ui/Spinner'

import { type LocalJobKind, stopLocalJob, useLocalJob } from './local-job'

interface LocalJobButtonProps {
  kind: LocalJobKind
  modelId: string
  label: string
  icon: LucideIcon
  isDisabled?: boolean
  isPrimary?: boolean
  onRun: () => void
}

/** Starts work of a local model. Asks for the download first, then shows progress in its place. */
export function LocalJobButton(props: LocalJobButtonProps) {
  const { kind, modelId, label, isDisabled = false, isPrimary = false } = props
  const [isAsking, setIsAsking] = useState(false)
  const { models, start, cancel } = useModelDownload()

  const job = useLocalJob(
    useShallow((state) => {
      return { kind: state.kind, percent: state.percent }
    }),
  )

  const isRunning = job.kind === kind
  const Icon = props.icon
  const variant = isPrimary ? 'primary' : 'soft'

  const model =
    models.find((entry) => {
      return entry.id === modelId
    }) ?? null

  const handleStart = () => {
    if (model?.state === 'installed') {
      props.onRun()
    } else {
      setIsAsking(true)
    }
  }

  return (
    <>
      {!isRunning && (
        <Button
          variant={variant}
          disabled={isDisabled || isEmpty(models) || !isNil(job.kind)}
          onClick={handleStart}
          data-local-job={kind}
        >
          <Icon size={14} aria-hidden />
          {label}
        </Button>
      )}
      {isRunning && (
        <div data-local-job-progress={kind} className="flex h-9 items-center gap-2">
          <Spinner size={13} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-xs text-fg-2 tabular-nums">
              {label} {Math.round(job.percent)}%
            </span>
            <ProgressBar value={job.percent / 100} label={label} />
          </div>
          <Button size="sm" onClick={stopLocalJob}>
            Cancel
          </Button>
        </div>
      )}
      <DownloadDialog
        model={model}
        isOpen={isAsking}
        onOpenChange={setIsAsking}
        onReady={props.onRun}
        onStart={start}
        onCancel={cancel}
      />
    </>
  )
}
