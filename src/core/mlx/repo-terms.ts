import { compact, isEmpty, isNil, isString } from 'lodash-es'
import { z } from 'zod'

import { isOneOf } from '../guards'
import { parseRepoLink } from './repo-link'

/** `open` means signed in and not asked yet. `reconnect` is a sign-in that may not ask. `pending` waits for the author. */
export type TermsState = MlxTerms['state']

type TermsFieldType = 'text' | 'checkbox' | 'select'

interface TermsOption {
  label: string
  value: string
}

/** One question of the author. `name` is the question itself. */
export interface TermsField {
  name: string
  type: TermsFieldType
  options: readonly TermsOption[]
}

/** The part of a model card that asks for something before the files open. */
export interface TermsCard {
  extra_gated_prompt?: string | null
  extra_gated_description?: string | null
  extra_gated_fields?: unknown
}

/** Why Hugging Face kept a file closed. Rows show the terms instead of these. */
export const ACCESS_ERRORS = {
  account: 'This download needs a Hugging Face account. Connect it in Settings.',
  terms:
    'Hugging Face knows your account, but you have no access yet. Agree to the terms of the author, then resume.',
} as const

export function isAccessError(message: string): boolean {
  return isOneOf(Object.values(ACCESS_ERRORS), message)
}

export interface MlxTerms {
  repoId: string
  url: string
  state: 'granted' | 'sign-in' | 'reconnect' | 'open' | 'pending' | 'rejected'

  /** Text of the author, one entry per paragraph. */
  text: readonly string[]
  fields: readonly TermsField[]

  /** The author asks for something the app has no field for, so only the page will do. */
  isOnPage: boolean
}

export type TermsAnswers = Readonly<Partial<Record<string, string | boolean>>>

const RepoIdSchema = z.string().refine((value) => {
  return parseRepoLink(value)?.repoId === value
}, 'Not a Hugging Face repo')

const AnswerSchema = z.union([z.string().max(500), z.boolean()])

export const MlxTermsQuerySchema = z.object({ repoId: RepoIdSchema })

export const MlxTermsBodySchema = z.object({
  repoId: RepoIdSchema,

  /** Only the user agrees, never the app for them. */
  hasAgreed: z.literal(true),
  answers: z.record(z.string().max(500), AnswerSchema),
})

export type MlxTermsBody = z.infer<typeof MlxTermsBodySchema>

const LabelledOptionSchema = z.object({ label: z.string(), value: z.string() })
const OptionSchema = z.union([z.string(), LabelledOptionSchema])

const PlainTypeSchema = z.enum(['text', 'checkbox'])
const PlainFieldSchema = z.object({ type: PlainTypeSchema })

const SelectFieldSchema = z.object({
  type: z.literal('select'),
  options: z.array(OptionSchema).min(1),
})

const FieldSchema = z.union([PlainTypeSchema, PlainFieldSchema, SelectFieldSchema])

const FieldsSchema = z.record(z.string(), FieldSchema)

type RawField = z.infer<typeof FieldSchema>

function fieldOf(name: string, raw: RawField): TermsField {
  if (isString(raw)) {
    return { name, type: raw, options: [] }
  }

  if (raw.type !== 'select') {
    return { name, type: raw.type, options: [] }
  }

  const options = raw.options.map((option) => {
    if (isString(option)) {
      return { label: option, value: option }
    }

    return option
  })

  return { name, type: 'select', options }
}

type CardTerms = Pick<MlxTerms, 'text' | 'fields' | 'isOnPage'>

/**
 * What the author says and asks. One question of a kind the app does not know, such as a
 * birth date or a location, sends the user to the page: leaving it out would be a false answer.
 */
export function termsOfCard(card: TermsCard | null): CardTerms {
  const text = compact([card?.extra_gated_prompt, card?.extra_gated_description])
    .flatMap((part) => {
      return part.split(/\n\s*\n/)
    })
    .map((part) => {
      return part.trim()
    })
    .filter((part) => {
      return !isEmpty(part)
    })

  const raw = card?.extra_gated_fields

  if (isNil(raw)) {
    return { text, fields: [], isOnPage: false }
  }

  const parsed = FieldsSchema.safeParse(raw)

  if (!parsed.success) {
    return { text, fields: [], isOnPage: true }
  }

  const fields = Object.entries(parsed.data).map(([name, field]) => {
    return fieldOf(name, field)
  })

  return { text, fields, isOnPage: false }
}

/** What a web form sends for a ticked box. Hugging Face takes every answer as text. */
const TICKED = 'on'

/** An answer the form can send, or null while it is missing. */
export function answerOf(field: TermsField, answers: TermsAnswers): string | null {
  const answer = answers[field.name]

  if (field.type === 'checkbox') {
    if (answer === true) {
      return TICKED
    }

    return null
  }

  if (!isString(answer) || answer.trim() === '') {
    return null
  }

  const isKnown = field.options.some((option) => {
    return option.value === answer
  })

  if (field.type === 'select') {
    const choice = isKnown ? answer : null

    return choice
  }

  return answer.trim()
}

/**
 * Sites the desktop app may open from the text of an author: Hugging Face and the pages of the
 * authors in our own lists. The same hosts are in `src-tauri/capabilities/default.json`.
 */
export const TERMS_HOSTS = ['huggingface.co', 'static.lightricks.com', 'bfl.ai'] as const

export function canOpenTermsUrl(url: string): boolean {
  return isOneOf(TERMS_HOSTS, new URL(url).hostname)
}

export interface TermsPart {
  text: string

  /** Set for a link. */
  url: string | null
}

const LINK_PATTERN =
  /\[([^\]]+)\]\((https:\/\/[^\s)]+)\)|<a\s[^>]*?href="(https:\/\/[^"]+)"[^>]*>([^<]*)<\/a>/g

function plain(text: string): string {
  return text
    .replaceAll(/<[^>]*>/g, '')
    .replaceAll(/^#+\s*/gm, '')
    .replaceAll('**', '')
}

/** Splits one paragraph of a model card into text and links. No HTML of the author is kept. */
export function termsParts(paragraph: string): TermsPart[] {
  const parts: TermsPart[] = []
  let end = 0

  for (const match of paragraph.matchAll(LINK_PATTERN)) {
    const [whole, markdownText, markdownUrl, htmlUrl, htmlText] = match

    parts.push(
      { text: plain(paragraph.slice(end, match.index)), url: null },
      {
        text: plain(markdownText ?? htmlText ?? ''),
        url: markdownUrl ?? htmlUrl ?? null,
      },
    )

    end = match.index + whole.length
  }

  parts.push({ text: plain(paragraph.slice(end)), url: null })

  return parts.filter((part) => {
    return part.text !== ''
  })
}
