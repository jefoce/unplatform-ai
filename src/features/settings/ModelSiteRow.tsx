'use client'

import { isNull } from 'lodash-es'

import { MODEL_SITE_SIGN_IN, type ModelSite, type ModelSiteStatus } from '@/core/model-sites'
import { useAsyncAction } from '@/lib/use-async-action'
import { Button } from '@/ui/Button'

interface ModelSiteRowProps {
  site: ModelSite
  hint: string
  status: ModelSiteStatus | null
  onConnect: (site: ModelSite) => Promise<void>
  onDisconnect: (site: ModelSite) => Promise<void>
}

function lineOf(status: ModelSiteStatus | null, hint: string): string {
  if (status?.isWaiting === true) {
    return 'Waiting for you to approve it in the browser'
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
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-fg">{name}</p>
        <p className="text-xxs text-fg-2">{lineOf(status, hint)}</p>
        {!isNull(error) && <p className="text-xxs text-danger">{error}</p>}
      </div>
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
    </div>
  )
}
