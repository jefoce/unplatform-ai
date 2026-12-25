'use client'

import { type KeyboardEvent, useState } from 'react'

import { hasWords } from '@/core/scene/spoken-text'
import {
  LANGUAGE_LABELS,
  languageOf,
  maxLineOf,
  VOICE_LABELS,
  VOICE_LANGUAGES,
  type VoiceId,
  type VoiceLanguage,
  type VoiceLine,
  VOICES,
} from '@/core/scene/voice-line'
import { Button } from '@/ui/Button'
import { Textarea } from '@/ui/form/Textarea'
import { OptionPopover } from '@/ui/OptionPopover'
import { Spinner } from '@/ui/Spinner'

const START: VoiceLine = { text: '', voice: 'F1', language: 'en' }

/** `line` is what this person says now, to change it. */
interface VoiceLineFormProps {
  line: VoiceLine | undefined
  isBusy: boolean
  onSay: (line: VoiceLine) => void
}

/** Words to say, the voice and the language. The language follows the letters. */
export function VoiceLineForm(props: VoiceLineFormProps) {
  const { isBusy } = props
  const [line, setLine] = useState(props.line ?? START)
  const { text, voice, language } = line
  const most = maxLineOf(language)
  const isLong = text.length > most
  const canSay = hasWords(text) && !isLong && !isBusy

  const handleText = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value

    setLine({ ...line, text: next, language: languageOf(next, language) })
  }

  const handleVoice = (next: VoiceId) => {
    setLine({ ...line, voice: next })
  }

  const handleLanguage = (next: VoiceLanguage) => {
    setLine({ ...line, language: next })
  }

  const handleSay = () => {
    if (canSay) {
      props.onSay({ ...line, text: text.trim() })
    }
  }

  const handleKey = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      handleSay()
    }
  }

  return (
    <div className="space-y-2 pb-2">
      <Textarea
        aria-label="What to say"
        placeholder="What should this person say?"
        value={text}
        aria-invalid={isLong}
        className="min-h-20 text-xs"
        onChange={handleText}
        onKeyDown={handleKey}
      />
      <div className="grid grid-cols-2 gap-2">
        <OptionPopover
          label="Voice"
          options={VOICES}
          labels={VOICE_LABELS}
          value={voice}
          onValueChange={handleVoice}
          className="w-full justify-between text-xs"
        />
        <OptionPopover
          label="Language"
          options={VOICE_LANGUAGES}
          labels={LANGUAGE_LABELS}
          value={language}
          onValueChange={handleLanguage}
          className="w-full justify-between text-xs"
          contentClassName="scrollbar-thin max-h-80 overflow-y-auto"
        />
      </div>
      <Button size="sm" variant="primary" className="w-full" disabled={!canSay} onClick={handleSay}>
        {isBusy && <Spinner size={14} />}
        Say it
      </Button>
      {isLong && (
        <p className="text-xs text-danger">
          {text.length} of {most} letters. Make it shorter.
        </p>
      )}
      <p className="text-xxs text-fg-3">
        A computer voice, made on this computer. Say so when you publish it.
      </p>
    </div>
  )
}
