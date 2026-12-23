import { isNonEmptyString } from '@/core/guards'

interface ThumbTitleParams {
  name: string
  label?: string
  isBroken: boolean
  isMissing: boolean
}

export function thumbTitle(params: ThumbTitleParams): string {
  const { name, label, isBroken, isMissing } = params

  if (isBroken) {
    if (isMissing) {
      return `File missing: ${name}`
    }

    return 'File deleted'
  }

  if (isNonEmptyString(label)) {
    return `${label} \u00b7 ${name}`
  }

  return name
}

export function thumbContent(title: string, note?: string): string {
  if (!isNonEmptyString(note)) {
    return title
  }

  return `${title} \u00b7 ${note}`
}
