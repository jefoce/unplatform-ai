'use client'

import type { ChangeEvent } from 'react'

import { Button } from '@/ui/Button'
import { Field } from '@/ui/form/Field'
import { Input } from '@/ui/form/Input'

interface MlxLinkFieldProps {
  link: string
  hint: string
  placeholder: string
  error: string | null
  isChecking: boolean
  onChange: (link: string) => void
  onCheck: () => void
}

/** Hugging Face link with its Check button. */
export function MlxLinkField(props: MlxLinkFieldProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    props.onChange(event.target.value)
  }

  return (
    <Field
      label="Hugging Face link"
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
