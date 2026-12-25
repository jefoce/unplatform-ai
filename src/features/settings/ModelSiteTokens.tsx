'use client'

import { isEmpty, map } from 'lodash-es'

import type { ModelSite } from '@/core/model-sites'
import type { ProviderLink, ProviderSecretField } from '@/core/providers/types'
import type { SecretName } from '@/core/secret-names'
import type { SecretKeyStatus } from '@/core/types'
import { useBoolean } from '@/lib/use-boolean'

import { ProviderLinkButton } from './ProviderLinkButton'
import { SecretFields } from './SecretFields'
import type { SecretChange } from './use-settings-draft'

interface SiteToken {
  site: ModelSite
  link: ProviderLink
  field: ProviderSecretField
}

const TOKENS: readonly SiteToken[] = [
  {
    site: 'huggingface',
    link: { label: 'Hugging Face tokens', url: 'https://huggingface.co/settings/tokens' },
    field: {
      name: 'HUGGINGFACE_TOKEN',
      label: 'Hugging Face token (optional)',
      placeholder: 'hf_...',
      isSecret: true,
      hint: 'a read token is enough, only needed for models that ask you to accept terms',
    },
  },
  {
    site: 'civitai',
    link: { label: 'Civitai keys', url: 'https://civitai.com/user/account' },
    field: {
      name: 'CIVITAI_TOKEN',
      label: 'Civitai API key (optional)',
      placeholder: '',
      isSecret: true,
      hint: 'many LoRA authors allow downloads only with an account',
    },
  },
]

interface ModelSiteTokensProps {
  keys: Record<SecretName, SecretKeyStatus>

  /** Sites with a sign-in. It wins over a token, so they offer no field. */
  connected: readonly ModelSite[]
  values: Partial<Record<SecretName, string | null>>
  onChange: (name: SecretName, change: SecretChange) => void
}

/** Pasted tokens, only for sites without a sign-in. */
export function ModelSiteTokens(props: ModelSiteTokensProps) {
  const { connected, keys } = props

  const tokens = TOKENS.filter((token) => {
    return !connected.includes(token.site)
  })

  const hasToken = tokens.some((token) => {
    return keys[token.field.name].set
  })

  const opened = useBoolean(hasToken)

  if (isEmpty(tokens)) {
    return null
  }

  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <button
          type="button"
          aria-expanded={opened.value}
          className="text-xxs text-fg-2 hover:text-fg hover:underline"
          onClick={opened.toggle}
        >
          Use a token instead
        </button>
        {opened.value && (
          <div className="flex gap-3">
            {tokens.map((token) => {
              return <ProviderLinkButton key={token.site} link={token.link} />
            })}
          </div>
        )}
      </div>
      {opened.value && (
        <SecretFields
          fields={map(tokens, 'field')}
          keys={keys}
          values={props.values}
          onChange={props.onChange}
        />
      )}
    </>
  )
}
