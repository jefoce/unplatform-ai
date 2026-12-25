import { z } from 'zod'

export const PercentSchema = z.number().min(0).max(100)
export const ColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i)
