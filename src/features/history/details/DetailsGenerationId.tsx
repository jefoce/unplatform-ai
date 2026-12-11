'use client'

import { isNil } from 'lodash-es'

import { copyText } from '@/lib/notify'
import { Button } from '@/ui/Button'

interface DetailsGenerationIdProps {
  generationId: string | null
}

/**
 * Copyable provider generation id for one paid image.
 */
export function DetailsGenerationId(props: DetailsGenerationIdProps) {
  const { generationId } = props

  if (isNil(generationId)) {
    return null
  }

  const handleCopy = () => {
    return void copyText(generationId, 'Generation ID copied')
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      title="Copy generation ID"
      onClick={handleCopy}
      className="h-auto min-w-0 justify-start self-start p-0 text-xxs font-normal text-fg-2 hover:bg-transparent hover:text-fg"
    >
      <span className="truncate font-mono">ID {generationId}</span>
    </Button>
  )
}
