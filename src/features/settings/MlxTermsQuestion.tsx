'use client'

import { isString } from 'lodash-es'
import type { ChangeEvent } from 'react'

import type { TermsField } from '@/core/mlx/repo-terms'
import { Field } from '@/ui/form/Field'
import { Input } from '@/ui/form/Input'
import { Switch } from '@/ui/form/Switch'

import { MlxChoiceField } from './MlxChoiceField'

interface MlxTermsQuestionProps {
  field: TermsField
  value: string | boolean | undefined
  onChange: (name: string, value: string | boolean) => void
}

/** One question of the author, in their own words. */
export function MlxTermsQuestion(props: MlxTermsQuestionProps) {
  const { field, value } = props
  const isText = isString(value)
  const text = isText ? value : ''

  const handleValue = (next: string | boolean) => {
    props.onChange(field.name, next)
  }

  const handleText = (event: ChangeEvent<HTMLInputElement>) => {
    handleValue(event.target.value)
  }

  if (field.type === 'checkbox') {
    return <Switch label={field.name} checked={value === true} onCheckedChange={handleValue} />
  }

  if (field.type === 'select') {
    const labels = Object.fromEntries(
      field.options.map((option) => {
        return [option.value, option.label]
      }),
    )

    return (
      <MlxChoiceField
        label={field.name}
        options={Object.keys(labels)}
        labels={{ ...labels, '': 'Choose' }}
        value={text}
        onChange={handleValue}
      />
    )
  }

  return (
    <Field label={field.name}>
      <Input value={text} maxLength={500} onChange={handleText} />
    </Field>
  )
}
