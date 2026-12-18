import type { SecretName } from '@/core/secret-names'

export type Edits = Partial<Record<SecretName, string | null>>
