'use client'

import { isNull } from 'lodash-es'
import type { ChangeEvent } from 'react'

import type { MlxLoraCheck, MlxLoraFile as LoraFile } from '@/core/api/mlx'
import { loraIdOf } from '@/core/mlx/installed-id'
import { MLX_NAME_MAX } from '@/core/mlx/user-preset'
import { ModelLicenseLink } from '@/features/models/ModelLicenseLink'
import { Field } from '@/ui/form/Field'
import { Input } from '@/ui/form/Input'
import { Switch } from '@/ui/form/Switch'

import { downloadSizeText } from './download-size-text'
import { MlxChoiceField } from './MlxChoiceField'
import { useBytesLeft } from './use-bytes-left'

interface MlxLoraFileProps {
  check: MlxLoraCheck
  file: LoraFile
  name: string
  hasAcceptedLicense: boolean
  onSelect: (path: string) => void
  onNameChange: (name: string) => void
  onLicenseChange: (hasAccepted: boolean) => void
}

/** Which file of the page to take, its name in the app, and its license. */
export function MlxLoraFile(props: MlxLoraFileProps) {
  const { check, file } = props
  const bytesLeft = useBytesLeft()
  const size = downloadSizeText(bytesLeft(loraIdOf(check.repoId, file.path), file.bytes))

  const paths = check.files.map((item) => {
    return item.path
  })

  const labels = Object.fromEntries(
    check.files.map((item) => {
      return [item.path, item.label]
    }),
  )

  const handleNameChange = (event: ChangeEvent<HTMLInputElement>) => {
    props.onNameChange(event.target.value)
  }

  return (
    <>
      <MlxChoiceField
        label="File"
        options={paths}
        labels={labels}
        value={file.path}
        onChange={props.onSelect}
      />
      {!isNull(check.warning) && <p className="text-xxs text-warn">{check.warning}</p>}
      <p className="text-xxs text-fg-2">
        {size}. License:{' '}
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
