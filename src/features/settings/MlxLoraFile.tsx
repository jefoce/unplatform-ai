'use client'

import type { ChangeEvent } from 'react'

import type { MlxLoraCheck } from '@/core/api/mlx'
import type { RepoFile } from '@/core/mlx/repo-facts'
import { MLX_NAME_MAX } from '@/core/mlx/user-preset'
import { ModelLicenseLink } from '@/features/models/ModelLicenseLink'
import { formatBytes } from '@/lib/format'
import { Field } from '@/ui/form/Field'
import { Input } from '@/ui/form/Input'
import { Switch } from '@/ui/form/Switch'

import { MlxChoiceField } from './MlxChoiceField'

interface MlxLoraFileProps {
  check: MlxLoraCheck
  file: RepoFile
  name: string
  hasAcceptedLicense: boolean
  onSelect: (path: string) => void
  onNameChange: (name: string) => void
  onLicenseChange: (hasAccepted: boolean) => void
}

/** Which file of the repo to take, its name in the app, and its license. */
export function MlxLoraFile(props: MlxLoraFileProps) {
  const { check, file } = props

  const paths = check.files.map((item) => {
    return item.path
  })

  const handleNameChange = (event: ChangeEvent<HTMLInputElement>) => {
    props.onNameChange(event.target.value)
  }

  return (
    <>
      <MlxChoiceField label="File" options={paths} value={file.path} onChange={props.onSelect} />
      <p className="text-xxs text-fg-2">
        {formatBytes(file.bytes)}. License:{' '}
        <ModelLicenseLink
          url={check.license.url ?? ''}
          label={check.license.name ?? check.license.id ?? 'Not stated'}
        />
      </p>
      <Field label="Name">
        <Input value={props.name} maxLength={MLX_NAME_MAX} onChange={handleNameChange} />
      </Field>
      <Switch
        label="I have read the license"
        checked={props.hasAcceptedLicense}
        onCheckedChange={props.onLicenseChange}
      />
    </>
  )
}
