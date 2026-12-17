// @ts-check
import '../onnx/early-priority.mjs'

import { executionProvidersFor, intraOpThreadsFor } from '../onnx/execution-providers.mjs'
import { startWorker } from '../onnx/worker-core.mjs'
import { runMattingImageJob } from './image-job.mjs'
import { handle, runMask } from './preprocess.mjs'

startWorker({
  tool: 'matting',
  executionProviders: executionProvidersFor,
  intraOpNumThreads: intraOpThreadsFor,
  handle,
  imageJob: (core, message) => runMattingImageJob(core, /** @type {any} */ (message), runMask),
})
