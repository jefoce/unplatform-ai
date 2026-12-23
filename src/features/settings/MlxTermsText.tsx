import { isNull } from 'lodash-es'

import { canOpenTermsUrl, type TermsPart, termsParts } from '@/core/mlx/repo-terms'
import { ModelLicenseLink } from '@/features/models/ModelLicenseLink'

interface MlxTermsTextProps {
  paragraph: string
}

function renderPart(part: TermsPart, index: number) {
  if (isNull(part.url)) {
    return <span key={index}>{part.text}</span>
  }

  // The desktop app opens only known sites. Any other address is shown to copy.
  if (!canOpenTermsUrl(part.url)) {
    return (
      <span key={index}>
        {part.text} ({part.url})
      </span>
    )
  }

  return (
    <ModelLicenseLink key={index} url={part.url} label={part.text} className="text-fg underline" />
  )
}

/** One paragraph of the author, as plain text with links. */
export function MlxTermsText(props: MlxTermsTextProps) {
  return (
    <p className="text-xxs wrap-break-word whitespace-pre-line text-fg-2 select-text">
      {termsParts(props.paragraph).map(renderPart)}
    </p>
  )
}
