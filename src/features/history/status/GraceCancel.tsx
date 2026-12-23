'use client'

import { type CSSProperties, useMemo } from 'react'
import { Ban } from 'lucide-react'

import { SUBMIT_GRACE_MS } from '@/core/constants'
import { graceDelayMs } from '@/core/submit-state'
import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'

import { PILL_CLASSES, PILL_LABEL_CLASSES, PILL_LABEL_SHOWN_CLASSES } from './status-tone'

interface GraceCancelProps {
  notBefore?: string
  seconds: number
  onCancel: () => void
  isLabelVisible: boolean
  isLocal?: boolean
}

function graceText(seconds: number, isLocal: boolean): string {
  if (isLocal) {
    return `Starts in ${seconds} s. Cancel now and nothing runs.`
  }

  return `Sends to OpenRouter in ${seconds} s. Cancel now and nothing is sent or charged.`
}

/** Cancel pill that fades over the grace window captured on mount. */
export function GraceCancel(props: GraceCancelProps) {
  const { notBefore, seconds, isLabelVisible } = props

  const remainingMs = useMemo(() => {
    return graceDelayMs(notBefore)
  }, [notBefore])

  const style = {
    '--grace-start': Math.min(1, remainingMs / SUBMIT_GRACE_MS),
    animationDuration: `${remainingMs}ms`,
  } as CSSProperties

  return (
    <Tooltip content={graceText(seconds, props.isLocal === true)}>
      <button
        type="button"
        data-grace-cancel
        aria-label={`Cancel sending, ${seconds} seconds left`}
        onClick={props.onCancel}
        style={style}
        className={cn(
          PILL_CLASSES,
          'ml-auto shrink-0 text-fg transition-colors grace-fade hover:bg-hover-strong hover:opacity-100! focus-visible:opacity-100!',
        )}
      >
        <Ban size={16} className="shrink-0" aria-hidden />
        <span
          data-status-label
          className={cn(PILL_LABEL_CLASSES, isLabelVisible && PILL_LABEL_SHOWN_CLASSES)}
        >
          Cancel
        </span>
      </button>
    </Tooltip>
  )
}
