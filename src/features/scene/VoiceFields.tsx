'use client'

import { isNil } from 'lodash-es'

import type { SceneObject } from '@/core/scene/scene-object'
import type { VoiceLine } from '@/core/scene/voice-line'
import type { UploadItem } from '@/core/schemas/upload-item'
import { ToolDownloadSection } from '@/features/tools/ToolDownloadSection'
import { useBoolean } from '@/lib/use-boolean'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'

import { PanelSection } from './PanelSection'
import { useAddVoice } from './use-add-voice'
import { VoiceLineForm } from './VoiceLineForm'
import { VoicePicker } from './VoicePicker'
import { VoiceSettings } from './VoiceSettings'

interface VoiceFieldsProps {
  object: SceneObject
  clipSeconds: number
}

/** Typed words or a voice file that move the mouth. The expression stays the user's choice. */
export function VoiceFields(props: VoiceFieldsProps) {
  const { object, clipSeconds } = props
  const speech = object.body?.speech
  const picker = useBoolean()
  const { isBusy, download, addFile, addLine } = useAddVoice()

  // Words that were typed stay open, so they are easy to change.
  const typing = useBoolean(!isNil(speech?.line))

  const handlePick = (upload: UploadItem) => {
    typing.off()
    addFile(object.id, upload)
  }

  const handleSay = (line: VoiceLine) => {
    addLine(object.id, line)
  }

  return (
    <PanelSection title="Voice" layout="rows" action={isBusy && <Spinner size={14} />}>
      <div className="mb-2 grid grid-cols-2 gap-2">
        <Button size="sm" variant="soft" aria-expanded={typing.value} onClick={typing.toggle}>
          Type text
        </Button>
        <Button size="sm" variant="soft" disabled={isBusy} onClick={picker.on}>
          Audio file
        </Button>
      </div>
      {typing.value && <VoiceLineForm line={speech?.line} isBusy={isBusy} onSay={handleSay} />}
      {isNil(speech) && !typing.value && (
        <p className="text-xs text-fg-3">The lips follow the words. Pick the feeling below.</p>
      )}
      {!isNil(speech) && (
        <VoiceSettings objectId={object.id} speech={speech} clipSeconds={clipSeconds} />
      )}
      <VoicePicker isOpen={picker.value} onOpenChange={picker.set} onPick={handlePick} />
      <ToolDownloadSection title="Voice" download={download} />
    </PanelSection>
  )
}
