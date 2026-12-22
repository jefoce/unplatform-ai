'use client'

import type { ProviderSecretField } from '@/core/providers/types'
import type { SecretName } from '@/core/secret-names'
import type { SecretKeyStatus } from '@/core/types'

import { ProviderLinkButton } from './ProviderLinkButton'
import { SecretFields } from './SecretFields'
import type { SecretChange } from './use-settings-draft'

const TOKEN_LINK = { label: 'Access tokens', url: 'https://huggingface.co/settings/tokens' }

const TOKEN_FIELDS: readonly ProviderSecretField[] = [
  {
    name: 'HUGGINGFACE_TOKEN',
    label: 'Access token (optional)',
    placeholder: 'hf_...',
    isSecret: true,
    hint: 'a read token is enough, only needed for models that ask you to accept terms',
  },
]

interface HuggingFaceSectionProps {
  keys: Record<SecretName, SecretKeyStatus>
  values: Partial<Record<SecretName, string | null>>
  onChange: (name: SecretName, change: SecretChange) => void
}

/** Token for downloading models from Hugging Face. */
export function HuggingFaceSection(props: HuggingFaceSectionProps) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-fg-2 uppercase">Hugging Face</h3>
        <ProviderLinkButton link={TOKEN_LINK} />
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
