'use client'

import { isNull } from 'lodash-es'

import { MODEL_SITE_SIGN_IN, type ModelSite, type ModelSiteStatus } from '@/core/model-sites'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'

import { WAITING_LINE } from './connect-text'
import { ConnectRow } from './ConnectRow'

interface ModelSiteRowProps {
  site: ModelSite
  hint: string
  status: ModelSiteStatus | null
  onConnect: (site: ModelSite) => Promise<void>
  onDisconnect: (site: ModelSite) => Promise<void>
}

function lineOf(status: ModelSiteStatus | null, hint: string): string {
  if (status?.isWaiting === true) {
    return WAITING_LINE
  }

  if (status?.isConnected !== true) {
    return hint
  }

  if (isNull(status.user)) {
    return 'Connected'
  }

  return `Connected as ${status.user}`
}

/** An old failure says nothing once a new try runs. */
function errorOf(status: ModelSiteStatus | null): string | null {
  if (status?.isWaiting === true) {
    return null
  }

  return status?.error ?? null
}

/** One model site with its Connect button, or the account behind it. */
export function ModelSiteRow(props: ModelSiteRowProps) {
  const { site, hint, status } = props
  const { name } = MODEL_SITE_SIGN_IN[site]
  const isWaiting = status?.isWaiting === true
  const canConnect = !isWaiting && status?.isConnected !== true
  const error = errorOf(status)
  const endLabel = isWaiting ? 'Cancel' : 'Disconnect'

  const connecting = useAsyncAction(() => {
    return props.onConnect(site)
  })

  const ending = useAsyncAction(() => {
    return props.onDisconnect(site)
  })

  return (
    <ConnectRow name={name} line={lineOf(status, hint)} error={error}>
      {canConnect && (
        <Button
          size="sm"
          variant="soft"
          aria-label={`Connect ${name}`}
          loading={connecting.isRunning}
          onClick={connecting.run}
        >
          Connect
        </Button>
      )}
      {!canConnect && (
        <Button size="sm" variant="ghost" loading={ending.isRunning} onClick={ending.run}>
          {endLabel}
        </Button>
      )}
    </ConnectRow>
  )
}
