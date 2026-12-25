'use client'

import { KEY_LIFETIMES, type KeyLifetime, MAX_KEY_LIMIT_USD } from '@/core/api/connections'
import { isOneOf } from '@/core/guards'
import { Field } from '@/ui/form/Field'
import { NumberInput } from '@/ui/form/NumberInput'

import { MlxChoiceField } from './MlxChoiceField'

interface OpenRouterKeyOptionsProps {
  limit: number | null
  lifetime: KeyLifetime
  onLimitChange: (limit: number | null) => void
  onLifetimeChange: (lifetime: KeyLifetime) => void
}

const LIFETIME_LABELS = {
  '7-days': '1 week',
  '30-days': '1 month',
  '90-days': '3 months',
  '1-year': '1 year',
  never: 'No end',
} satisfies Record<KeyLifetime, string>

/** Suggestions for the new key. The user can still change both on OpenRouter's page. */
export function OpenRouterKeyOptions(props: OpenRouterKeyOptionsProps) {
  const { limit, lifetime } = props

  const handleLifetimeChange = (value: string) => {
    if (isOneOf(KEY_LIFETIMES, value)) {
      props.onLifetimeChange(value)
    }
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label="Spend limit, $">
        <NumberInput
          value={limit}
          min={1}
          max={MAX_KEY_LIMIT_USD}
          placeholder="No limit"
          onValueChange={props.onLimitChange}
        />
      </Field>
      <MlxChoiceField
        label="Key lasts"
        options={KEY_LIFETIMES}
        labels={LIFETIME_LABELS}
        value={lifetime}
        onChange={handleLifetimeChange}
      />
    </div>
  )
}
