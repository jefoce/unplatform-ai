'use client'

import { MODEL_SITES, type ModelSite } from '@/core/model-sites'
import type { ProviderSecretField } from '@/core/providers/types'
import type { SecretName } from '@/core/secret-names'
import type { SecretKeyStatus } from '@/core/types'
import { useBoolean } from '@/lib/use-boolean'

import { ModelSiteRow } from './ModelSiteRow'
import { ProviderLinkButton } from './ProviderLinkButton'
import { SecretFields } from './SecretFields'
import { useModelSites } from './use-model-sites'
import type { SecretChange } from './use-settings-draft'

const SITE_LINKS = [
  { label: 'Hugging Face tokens', url: 'https://huggingface.co/settings/tokens' },
  { label: 'Civitai keys', url: 'https://civitai.com/user/account' },
]

const TOKEN_FIELDS: readonly ProviderSecretField[] = [
  {
    name: 'HUGGINGFACE_TOKEN',
    label: 'Hugging Face token (optional)',
    placeholder: 'hf_...',
    isSecret: true,
    hint: 'a read token is enough, only needed for models that ask you to accept terms',
  },
  {
    name: 'CIVITAI_TOKEN',
    label: 'Civitai API key (optional)',
    placeholder: '',
    isSecret: true,
    hint: 'many LoRA authors allow downloads only with an account',
  },
]

interface ModelSitesSectionProps {
  keys: Record<SecretName, SecretKeyStatus>
  values: Partial<Record<SecretName, string | null>>
  onChange: (name: SecretName, change: SecretChange) => void
}

const SITE_HINTS = {
  huggingface: 'For models that ask you to accept terms',
  civitai: 'For LoRAs whose author wants you signed in',
} satisfies Record<ModelSite, string>

/** Accounts on the sites models and LoRAs come from, or tokens in their place. Both are optional. */
export function ModelSitesSection(props: ModelSitesSectionProps) {
  const { keys } = props
  const sites = useModelSites()

  const hasToken = TOKEN_FIELDS.some((field) => {
    return keys[field.name].set
  })

  const tokens = useBoolean(hasToken)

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
      <div className="flex items-baseline justify-between gap-2">
        <button
          type="button"
          aria-expanded={tokens.value}
          className="text-xxs text-fg-2 hover:text-fg hover:underline"
          onClick={tokens.toggle}
        >
          Use a token instead
        </button>
        {tokens.value && (
          <div className="flex gap-3">
            {SITE_LINKS.map((link) => {
              return <ProviderLinkButton key={link.url} link={link} />
            })}
          </div>
        )}
      </div>
      {tokens.value && (
        <SecretFields
          fields={TOKEN_FIELDS}
          keys={keys}
          values={props.values}
          onChange={props.onChange}
        />
      )}
    </section>
  )
}
