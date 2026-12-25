'use client'

import { findPreset } from '@/core/presets'
import type { GeneratorTab } from '@/core/schemas/generation-record'
import type { ValidationIssue } from '@/core/validation/common'
import { ClearDraftButton } from '@/features/shared/ClearDraftButton'
import type { ErrorIndicatorMessage } from '@/features/shared/ErrorIndicatorRow'

import {
  PromptField,
  VIDEO_FRAMES_PROMPT_PLACEHOLDER,
  VIDEO_PROMPT_PLACEHOLDER,
} from '../prompt/PromptField'
import { useClearVideoDraft } from '../prompt/use-clear-video-draft'
import { useGeneratorStore } from '../store/store'
import { usePanelMentions } from './use-panel-mentions'

const PLACEHOLDERS = {
  frames: VIDEO_FRAMES_PROMPT_PLACEHOLDER,
  references: VIDEO_PROMPT_PLACEHOLDER,
  edit: 'What should change?',
  unknown: VIDEO_PROMPT_PLACEHOLDER,
} satisfies Record<GeneratorTab, string>

interface PanelPromptProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  warnings: ValidationIssue[]
  error: ErrorIndicatorMessage | undefined
}

/** Video prompt field wired to the active tab and its mention source. */
export function PanelPrompt(props: PanelPromptProps) {
  const { value, warnings } = props
  const promptMentions = usePanelMentions()
  const clear = useClearVideoDraft()

  const tab = useGeneratorStore((state) => {
    return state.tab
  })

  const isPromptDisabled = useGeneratorStore((state) => {
    return findPreset(state.presetId)?.promptMaxChars === 0
  })

  return (
    <PromptField
      value={value}
      onChange={props.onChange}
      onSubmit={props.onSubmit}
      warnings={warnings}
      error={props.error}
      placeholder={PLACEHOLDERS[tab]}
      isDisabled={isPromptDisabled}
      footerEnd={<ClearDraftButton isDisabled={clear.isDisabled} onClear={clear.clear} />}
      {...promptMentions}
    />
  )
}
