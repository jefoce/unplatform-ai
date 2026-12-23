'use client'

import { isNil } from 'lodash-es'

import type { MaskRunBadge } from '@/core/feed/grid-item'
import { formatUsd } from '@/core/pricing/format'
import { STATUS_HELP } from '@/core/status-help'
import { handleRetryMaskRun } from '@/features/image-generator/retry-mask-run'

import { confirmRegenerateAction } from '../actions/confirm-regenerate'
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

  let description = 'Retry this mask edit?'

  if (!isNil(badge.estimatedUsd)) {
    description = `Retry this mask edit for about ${formatUsd(badge.estimatedUsd)}?`
  }

  const handleConfirmRetry = () => {
    handleRetryMaskRun(badge.id)

    return Promise.resolve()
  }

  const handleRetry = () => {
    void confirmRegenerateAction({
      description,
      onConfirm: handleConfirmRetry,
    })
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
    onRetry: handleRetry,
    retryLabel: 'Retry',
  }

  return <StatusOverlay view={view} fill className={radius} />
}
