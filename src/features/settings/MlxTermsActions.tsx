'use client'

import type { ReactNode } from 'react'

import type { MlxTerms } from '@/core/mlx/repo-terms'
import { ModelLicenseLink } from '@/features/models/ModelLicenseLink'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'

import type { MlxTermsDraft } from './use-mlx-terms'

interface MlxTermsActionsProps {
  data: MlxTerms
  terms: MlxTermsDraft
  children?: ReactNode
}

/** Sign-in, a new look at the access, and the page of the author. */
export function MlxTermsActions(props: MlxTermsActionsProps) {
  const { data, terms } = props
  const isWaiting = terms.sites.statusOf('huggingface')?.isWaiting === true
  const isReconnect = data.state === 'reconnect'
  const shouldConnect = isReconnect || data.state === 'sign-in'
  const isOutside = data.state === 'pending' || data.isOnPage
  const connectLabel = isReconnect ? 'Connect again' : 'Connect'

  const connecting = useAsyncAction(() => {
    return terms.sites.connect('huggingface')
  })

  return (
    <div className="flex items-center gap-3">
      {props.children}
      {shouldConnect && (
        <Button
          size="sm"
          variant="soft"
          loading={connecting.isRunning || isWaiting}
          onClick={connecting.run}
        >
          {connectLabel}
        </Button>
      )}
      {!shouldConnect && isOutside && (
        <Button size="sm" variant="soft" loading={terms.isChecking} onClick={terms.recheck}>
          Check again
        </Button>
      )}
      <ModelLicenseLink url={data.url} label="Open the page" className="text-xxs text-fg-2" />
    </div>
  )
}
