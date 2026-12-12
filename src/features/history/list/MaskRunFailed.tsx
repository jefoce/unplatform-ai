'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { MaskRunBadge } from '@/core/feed/grid-item'
import { formatEstimate } from '@/core/pricing/format'
import { STATUS_HELP } from '@/core/status-help'
import { handleRetryMaskRun } from '@/features/image-generator/retry-mask-run'

import { RegenerateDialog } from '../actions/RegenerateDialog'
import type { StatusView } from '../status/status-view'
import { StatusOverlay } from '../status/StatusOverlay'

interface MaskRunFailedProps {
  badge: MaskRunBadge
  radius: string
}

/**
 * Failed mask edit drawn on the source card, with a paid retry confirm.
 */
export function MaskRunFailed(props: MaskRunFailedProps) {
  const { badge, radius } = props
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)

  const handleOpen = () => {
    setIsConfirmOpen(true)
  }

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      setIsConfirmOpen(false)
    }
  }

  const handleConfirm = async () => {
    handleRetryMaskRun(badge.id)
    setIsConfirmOpen(false)
  }

  const view: StatusView = {
    label: STATUS_HELP.failed.label,
    tone: 'red',
    help: STATUS_HELP.failed,
    error: {
      title: 'The mask edit failed. Retry it, or dismiss it in the viewer.',
      kind: 'app',
      retry: true,
      raw: badge.id,
    },
    line: null,
    onRetry: handleOpen,
    retryLabel: 'Retry',
  }

  let description = 'Retry this mask edit?'

  if (!isNil(badge.estimatedUsd)) {
    description = `Retry this mask edit for about ${formatEstimate(badge.estimatedUsd)}?`
  }

  return (
    <>
      <StatusOverlay view={view} fill className={radius} />
      <RegenerateDialog
        open={isConfirmOpen}
        onOpenChange={handleOpenChange}
        description={description}
        onConfirm={handleConfirm}
      />
    </>
  )
}
