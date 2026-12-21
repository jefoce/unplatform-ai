import { z } from 'zod'

export const SECRET_PROBE_STATES = [
  'has-access',
  'needs-access',
  'no-keys',
  'no-secure-store',
  'failed',
] as const

export type SecretProbeState = (typeof SECRET_PROBE_STATES)[number]

export const SecretProbeStateSchema = z.enum(SECRET_PROBE_STATES)

/**
 * Silent keychain access probe result.
 * Names only, never values.
 */
export const SecretProbeResultSchema = z.object({
  state: SecretProbeStateSchema,
  names: z.array(z.string()),
  error: z.string().optional(),
})

export type SecretProbeResult = z.infer<typeof SecretProbeResultSchema>

export const SECRET_STORAGE_CHOICES = ['system', 'file'] as const

export type SecretStorageChoice = (typeof SECRET_STORAGE_CHOICES)[number]

export const SecretStorageSchema = z.enum(SECRET_STORAGE_CHOICES)

export const SECRET_PROMPT_KINDS = ['explain', 'restore'] as const

export type SecretPromptKind = (typeof SECRET_PROMPT_KINDS)[number]

export const SecretPromptSchema = z.object({
  kind: z.enum(SECRET_PROMPT_KINDS),
  os: z.string(),
  names: z.array(z.string()),
  keyType: SecretStorageSchema,
})

export type SecretPrompt = z.infer<typeof SecretPromptSchema>

export const SECRET_ACCESS_ACTIONS = ['continue', 'restore', 'not-now'] as const

export type SecretAccessAction = (typeof SECRET_ACCESS_ACTIONS)[number]

export const SecretAccessActionSchema = z.enum(SECRET_ACCESS_ACTIONS)

export const SecretAccessBodySchema = z.object({
  action: SecretAccessActionSchema,
})

export const SecretStorageBodySchema = z.object({
  storage: SecretStorageSchema,
})

export const FILE_STORAGE_WARNING =
  'Keys in a file are not encrypted. Any app or script running as you can read them.'
