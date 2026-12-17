import { z } from 'zod'

export const UpaiCountSchema = z.object({ max: z.number().int().min(0) }).loose()

export type UpaiCount = z.infer<typeof UpaiCountSchema>
