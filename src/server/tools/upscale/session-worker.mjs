// @ts-check
import '../onnx/early-priority.mjs'

import { executionProvidersFor, intraOpThreadsFor } from '../onnx/execution-providers.mjs'
import { startWorker } from '../onnx/worker-core.mjs'
import { runUpscaleImageJob } from './image-job.mjs'
import { handle, runTile } from './preprocess.mjs'

startWorker({
  tool: 'upscale',
  executionProviders: executionProvidersFor,
  intraOpNumThreads: intraOpThreadsFor,
  handle,
  imageJob: (core, message) => runUpscaleImageJob(core, /** @type {any} */ (message), runTile),
})
