'use client'

import { graceDelayMs } from '@/core/submit-state'
import { useNow } from '@/lib/use-now'

import { GraceCancel } from './GraceCancel'

interface GraceCancelSlotProps {
  notBefore: string
  isLive?: boolean
  onCancel: () => void
  isLabelVisible: boolean
  isLocal?: boolean
}

/**
 * Keeps the one-second grace clock out of the card and status pill.
 */
export function GraceCancelSlot(props: GraceCancelSlotProps) {
  const { notBefore, isLive = true, isLabelVisible } = props
  const now = useNow(isLive)
  const remainingMs = graceDelayMs(notBefore, now)

  if (remainingMs <= 0) {
    return null
  }

  return (
    <GraceCancel
      key={notBefore}
      notBefore={notBefore}
      seconds={Math.ceil(remainingMs / 1000)}
      onCancel={props.onCancel}
      isLabelVisible={isLabelVisible}
      isLocal={props.isLocal}
    />
  )
}
