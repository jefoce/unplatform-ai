'use client'

import type { ChangeEvent } from 'react'

import { Button } from '@/ui/Button'
import { Field } from '@/ui/form/Field'
import { Input } from '@/ui/form/Input'

interface MlxLinkFieldProps {
  label: string
  link: string
  hint: string
  placeholder: string
  error: string | null
  isChecking: boolean
  onChange: (link: string) => void
  onCheck: () => void
}

/** Link to a model page with its Check button. */
export function MlxLinkField(props: MlxLinkFieldProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    props.onChange(event.target.value)
  }

  return (
    <Field
      label={props.label}
      hint={props.hint}
      error={props.error}
      trailing={
        <Button
          size="sm"
          variant="soft"
          className="h-9"
          disabled={props.link.trim() === ''}
          loading={props.isChecking}
          onClick={props.onCheck}
        >
          Check
        </Button>
      }
    >
      <Input
        value={props.link}
        placeholder={props.placeholder}
        spellCheck={false}
        onChange={handleChange}
      />
    </Field>
  )
}
