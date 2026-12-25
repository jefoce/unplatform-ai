import 'server-only'

import { createLimiter } from '../sync/limiter'

/** Captions and sound splitting take turns. Two large models at once could fill the memory. */
export const soundModelLimiter = createLimiter('editorSoundModels', 1)
