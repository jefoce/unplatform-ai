'use client'

import { Captions } from 'lucide-react'

import { SPEECH_MODEL_ID } from '@/core/models/model-types'

import { LocalJobButton } from '../local-models/LocalJobButton'
import { PanelSection } from '../panel/PanelSection'
import { useCaptionCount } from './caption-store'
import { makeCaptions } from './make-captions'

function handleMake(): void {
  void makeCaptions()
}

function targetText(count: number): string {
  if (count === 0) {
    return 'Add a clip with speech first'
  }

  if (count === 1) {
    return 'Writes down what is said, with the time of every word. Runs on this computer, in 25 European languages'
  }

  return `Listens to ${count} clips with sound. Pick a clip to use only that one`
}

/** Turns speech into captions. */
export function CaptionMaker() {
  const count = useCaptionCount()

  return (
    <PanelSection title="Captions">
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
    </PanelSection>
  )
}
