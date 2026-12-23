const ERROR_KINDS = [
  'content',
  'copyright',
  'real_person',
  'input',
  'busy',
  'provider',
  'account',
  'app',
  'unknown',
] as const

export type ErrorKind = (typeof ERROR_KINDS)[number]

/**
 * Kind for text that matches no error rule.
 */
export const UNKNOWN_ERROR_KIND: ErrorKind = ERROR_KINDS.at(-1) ?? 'unknown'

export interface FriendlyError {
  title: string
  hint?: string
  kind: ErrorKind
  retry: boolean
  raw: string
}

type Text = string | ((raw: string) => string)

type Matcher = string | RegExp | ((raw: string) => boolean)

export interface Rule {
  match: Matcher
  title: Text
  hint?: Text
  kind: ErrorKind
  retry?: boolean
}

export type HttpRule = Omit<Rule, 'match'>

export type HttpRuleTable = Readonly<Partial<Record<number, HttpRule>>>
