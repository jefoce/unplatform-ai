// @ts-check
import os from 'node:os'
import sharp from 'sharp'

import { ENGINE_THREAD_CAP } from './execution-providers.mjs'

sharp.concurrency(Math.max(1, Math.min(ENGINE_THREAD_CAP, os.availableParallelism())))

export default sharp
