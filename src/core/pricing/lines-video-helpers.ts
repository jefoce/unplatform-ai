import { z } from 'zod'

const RateValueSchema = z.union([z.number(), z.string().trim().min(1)])

const VIDEO_RESOLUTION_PATTERN = /^(?:[0-9]+(?:\.[0-9]+)?k|[0-9]+p)$/u

export function usdRate(value: unknown): number | null {
  const parsed = RateValueSchema.safeParse(value)

  if (!parsed.success) {
    return null
  }

  const numeric = Number(parsed.data)

  if (!Number.isFinite(numeric) || numeric < 0) {
    return null
  }

  return numeric
}

export function normalizedVideoResolution(rawResolution: string): string | null {
  const lower = rawResolution.toLowerCase()

  if (!VIDEO_RESOLUTION_PATTERN.test(lower)) {
    return null
  }

  return lower
}
