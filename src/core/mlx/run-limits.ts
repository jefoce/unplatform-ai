/** Longest single run on this Mac. Time in the queue does not count. */
export const MLX_MAX_RUN_MS = 6 * 60 * 60_000

/** Runs the MLX engine takes at once. It works on one, and its own queue holds the others. */
export const MLX_QUEUE_MAX = 200

/** Most local videos, and most local images, that may run or wait. They never count for the cloud. */
export const MLX_MAX_ACTIVE = 50

export const MLX_PROMPT_MAX_CHARS = 4000
