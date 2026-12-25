'use client'

import { Captions } from 'lucide-react'

import { SPEECH_MODEL_ID } from '@/core/models/model-types'

import { SECTION_TITLE_CLASSES } from '../editor-classes'
import { LocalJobButton } from '../local-models/LocalJobButton'
import { useCaptionCount } from './caption-store'
import { makeCaptions } from './make-captions'

function targetText(count: number): string {
  if (count === 0) {
    return 'Add a clip with speech first'
  }

  if (count === 1) {
    return 'Writes down what is said, with the time of every word. Runs on this computer, in 25 European languages'
  }

  return `Listens to ${count} clips with sound. Pick a clip to use only that one`
}

interface CaptionMakerProps {
  onDone: () => void
}

/** Turns speech into captions. */
export function CaptionMaker(props: CaptionMakerProps) {
  const count = useCaptionCount()

  const handleMake = () => {
    void makeCaptions().finally(props.onDone)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <h3 className={SECTION_TITLE_CLASSES}>Captions</h3>
      <p className="text-xs text-fg-3">{targetText(count)}</p>
      <LocalJobButton
        kind="captions"
        modelId={SPEECH_MODEL_ID}
        label="Auto captions"
        icon={Captions}
        isPrimary
        isDisabled={count === 0}
        onRun={handleMake}
      />
    </div>
  )
}
