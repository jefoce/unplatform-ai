'use client'

import { type ReactNode, useCallback, useMemo } from 'react'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { LexicalExtensionComposer } from '@lexical/react/LexicalExtensionComposer'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin'
import { PlainTextPlugin } from '@lexical/react/LexicalPlainTextPlugin'
import { defineExtension, type EditorState } from 'lexical'
import { BeautifulMentionsPlugin, createBeautifulMentionNode } from 'lexical-beautiful-mentions'
import { isNil } from 'lodash-es'

import type { ValidationIssue } from '@/core/validation/common'
import type { ErrorIndicatorMessage } from '@/features/shared/ErrorIndicatorRow'
import { cn } from '@/lib/cn'

import { AudioChip } from '../options/AudioChip'
import { SeedChip } from '../options/SeedChip'
import { ReferenceChip } from '../references/ReferenceChip'
import { ReferencePickerMenu } from '../references/ReferencePickerMenu'
import { ReferencePickerMenuItem } from '../references/ReferencePickerMenuItem'
import {
  mentionItems,
  type PromptMentionInserter,
  type PromptMentions,
  type PromptSlotFocuser,
  serializeEditor,
} from './prompt-convert'
import { PromptEditorBridge } from './PromptEditorBridge'
import { PromptErrorSlot } from './PromptErrorSlot'
import { PromptMentionsProvider } from './PromptMentionsProvider'
import { PromptWarnings } from './PromptWarnings'

export const VIDEO_PROMPT_PLACEHOLDER = 'Describe your video: @Image 1, @Video 1, @Audio 1..'

export const VIDEO_FRAMES_PROMPT_PLACEHOLDER = 'Describe your video..'

export const IMAGE_PROMPT_PLACEHOLDER = 'Describe your image: @Image 1, @Image 2..'

export const NO_PROMPT_PLACEHOLDER = 'This model takes no prompt'

const DEFAULT_EDITOR_CLASS =
  'block min-h-33 w-full p-3 text-sm/5 wrap-break-word whitespace-pre-wrap outline-none'

const EDITOR_NODES = createBeautifulMentionNode(ReferenceChip)

const EMPTY_MENTIONS: PromptMentions = { references: [], uploadsById: {} }

function placeholderClassFor(isInline: boolean): string {
  if (isInline) {
    return 'pointer-events-none absolute top-2 left-0 text-sm/5 text-fg-2'
  }

  return 'pointer-events-none absolute top-3 left-3 text-sm/5 text-fg-2'
}

function contentClassFor(className?: string): string {
  return cn(className ?? DEFAULT_EDITOR_CLASS, 'cursor-text select-text')
}

/** Remount key when the editor switches between panel, references and inline. */
function editorKeyFor(isInline: boolean, isMentions: boolean): string {
  if (isInline) {
    return 'inline'
  }

  if (isMentions) {
    return 'references'
  }

  return 'panel'
}

function handleEditorError(error: Error): void {
  throw error
}

// Module scope keeps the extension identity stable so the editor is not rebuilt.
const EDITOR_EXTENSION = defineExtension({
  name: 'prompt-editor',
  namespace: 'prompt-editor',
  nodes: [...EDITOR_NODES],
  onError: handleEditorError,
})

interface PromptFieldProps {
  value: string
  onSubmit: () => void
  onChange: (value: string) => void
  warnings?: ValidationIssue[]
  error?: ErrorIndicatorMessage
  placeholder?: string
  editorClassName?: string
  isInline?: boolean
  isReferences?: boolean
  isDisabled?: boolean
  mentions?: PromptMentions | null
  footerEnd?: ReactNode
  onFocusSlot?: PromptSlotFocuser
  onRegisterInserter?: (fn: PromptMentionInserter | null) => void
  onRegisterFocuser?: (fn: PromptSlotFocuser | null) => void
}

type PromptMentionGroups = ReturnType<typeof mentionItems>

interface PromptEditorParams {
  prompt: string
  placeholder: string
  placeholderClass: string
  contentClass: string
  editorKey: string
  isDisabled: boolean
  isMentions: boolean
  isReferences: boolean
  mentions: PromptMentions | null
  items: PromptMentionGroups
  handleChange: (state: EditorState) => void
  onSubmit: () => void
  onRegisterInserter?: (fn: PromptMentionInserter | null) => void
  onRegisterFocuser?: (fn: PromptSlotFocuser | null) => void
}

/**
 * Disabled placeholder or the lexical composer.
 * Provider sits above the composer so mention decorators render outside its children.
 */
function editorOf(params: PromptEditorParams) {
  const {
    prompt,
    placeholder,
    placeholderClass,
    contentClass,
    editorKey,
    isDisabled,
    isMentions,
    isReferences,
    mentions,
    items,
    handleChange,
  } = params

  if (isDisabled) {
    return (
      <div
        data-prompt-editor
        data-landmark="prompt-editor"
        aria-label="Prompt"
        aria-disabled="true"
        className={cn(contentClass, 'cursor-default text-fg-2 select-none')}
      >
        {NO_PROMPT_PLACEHOLDER}
      </div>
    )
  }

  return (
    <PromptMentionsProvider mentions={mentions}>
      <LexicalExtensionComposer key={editorKey} extension={EDITOR_EXTENSION} contentEditable={null}>
        <div className="relative" data-prompt-editor data-landmark="prompt-editor">
          <PlainTextPlugin
            contentEditable={<ContentEditable aria-label="Prompt" className={contentClass} />}
            placeholder={<p className={placeholderClass}>{placeholder}</p>}
            ErrorBoundary={LexicalErrorBoundary}
          />
          <OnChangePlugin ignoreSelectionChange onChange={handleChange} />
          <HistoryPlugin />
          <PromptEditorBridge
            prompt={prompt}
            onSubmit={params.onSubmit}
            isReferences={isReferences}
            mentions={mentions}
            onRegisterInserter={params.onRegisterInserter}
            onRegisterFocuser={params.onRegisterFocuser}
          />
          {isMentions && (
            <BeautifulMentionsPlugin
              items={items}
              triggers={['@']}
              creatable={false}
              allowSpaces={false}
              menuComponent={ReferencePickerMenu}
              menuItemComponent={ReferencePickerMenuItem}
            />
          )}
        </div>
      </LexicalExtensionComposer>
    </PromptMentionsProvider>
  )
}

/** Lexical prompt editor with a controlled value and optional reference chips. */
export function PromptField(props: PromptFieldProps) {
  const {
    value: prompt,
    onChange,
    warnings = [],
    placeholder = VIDEO_PROMPT_PLACEHOLDER,
    isInline = false,
    isReferences = true,
    isDisabled = false,
    mentions = null,
  } = props

  const isMentions = isReferences && !isNil(mentions)

  const items = useMemo(() => {
    return mentionItems(mentions ?? EMPTY_MENTIONS)
  }, [mentions])

  const handleChange = useCallback(
    (state: EditorState) => {
      onChange(serializeEditor(state))
    },
    [onChange],
  )

  const placeholderClass = placeholderClassFor(isInline)
  const contentClass = contentClassFor(props.editorClassName)
  const editorKey = editorKeyFor(isInline, isMentions)

  const editor = editorOf({
    prompt,
    placeholder,
    placeholderClass,
    contentClass,
    editorKey,
    isDisabled,
    isMentions,
    isReferences,
    mentions,
    items,
    handleChange,
    onSubmit: props.onSubmit,
    onRegisterInserter: props.onRegisterInserter,
    onRegisterFocuser: props.onRegisterFocuser,
  })

  if (isInline) {
    return editor
  }

  return (
    <div data-prompt-card className="mt-4 min-h-40 concentric glass-control">
      <div className="max-h-50 overflow-y-auto">
        <div className="px-3 pt-3 text-sm/5 font-medium text-fg-2">Prompt</div>
        {editor}
      </div>
      <div
        data-prompt-footer
        className="flex items-center gap-1 rounded-b-[inherit] px-3 pt-2 pb-3"
      >
        <AudioChip />
        <SeedChip />
        <div className="ml-auto flex min-w-0 items-center gap-1">
          <PromptWarnings warnings={warnings} onFocus={props.onFocusSlot} className="ml-0" />
          {props.footerEnd}
          <PromptErrorSlot error={props.error} />
        </div>
      </div>
    </div>
  )
}
