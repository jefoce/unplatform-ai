'use client'

import { MODEL_SITES, type ModelSite } from '@/core/model-sites'
import type { SecretName } from '@/core/secret-names'
import type { SecretKeyStatus } from '@/core/types'

import { ModelSiteRow } from './ModelSiteRow'
import { ModelSiteTokens } from './ModelSiteTokens'
import { useModelSites } from './use-model-sites'
import type { SecretChange } from './use-settings-draft'

interface ModelSitesSectionProps {
  keys: Record<SecretName, SecretKeyStatus>
  values: Partial<Record<SecretName, string | null>>
  onChange: (name: SecretName, change: SecretChange) => void
}

const SITE_HINTS = {
  huggingface: 'For models that ask you to accept terms',
  civitai: 'For LoRAs whose author wants you signed in',
} satisfies Record<ModelSite, string>

/** Accounts on the sites models and LoRAs come from, or a token for a site that is not connected. */
export function ModelSitesSection(props: ModelSitesSectionProps) {
  const sites = useModelSites()

  const connected = MODEL_SITES.filter((site) => {
    return sites.statusOf(site)?.isConnected === true
  })

  return (
    <section className="space-y-3">
      <h3 className="text-xs font-semibold tracking-wide text-fg-2 uppercase">Model downloads</h3>
      {MODEL_SITES.map((site) => {
        return (
          <ModelSiteRow
            key={site}
            site={site}
            hint={SITE_HINTS[site]}
            status={sites.statusOf(site)}
            onConnect={sites.connect}
            onDisconnect={sites.disconnect}
          />
        )
      })}
      <ModelSiteTokens
        connected={connected}
        keys={props.keys}
        values={props.values}
        onChange={props.onChange}
      />
    </section>
  )
}
