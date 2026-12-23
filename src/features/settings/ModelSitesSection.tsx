'use client'

import type { ProviderSecretField } from '@/core/providers/types'
import type { SecretName } from '@/core/secret-names'
import type { SecretKeyStatus } from '@/core/types'

import { ProviderLinkButton } from './ProviderLinkButton'
import { SecretFields } from './SecretFields'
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

/** Keys for the sites models and LoRAs come from. */
export function ModelSitesSection(props: ModelSitesSectionProps) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-fg-2 uppercase">Model downloads</h3>
        <div className="flex gap-3">
          {SITE_LINKS.map((link) => {
            return <ProviderLinkButton key={link.url} link={link} />
          })}
        </div>
      </div>
      <SecretFields
        fields={TOKEN_FIELDS}
        keys={props.keys}
        values={props.values}
        onChange={props.onChange}
      />
    </section>
  )
}
