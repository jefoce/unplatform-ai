import { z } from 'zod'

/** Below this even the smallest streamed model does not fit. */
export const MLX_MEMORY_LIMIT_MIN_GB = 4

/** Null for all a Mac can give. */
export const MlxMemoryLimitSchema = z
  .number()
  .int()
  .min(MLX_MEMORY_LIMIT_MIN_GB)
  .max(1024)
  .nullable()
