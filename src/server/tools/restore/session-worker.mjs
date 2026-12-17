// @ts-check
import '../onnx/early-priority.mjs'

import { executionProvidersFor, intraOpThreadsFor } from '../onnx/execution-providers.mjs'
import { startWorker } from '../onnx/worker-core.mjs'
import { runRestoreImageJob } from './image-job.mjs'
import { handle } from './preprocess.mjs'

startWorker({
  tool: 'restore',
  executionProviders: executionProvidersFor,
  intraOpNumThreads: intraOpThreadsFor,
  handle,
  imageJob: (core, message) => {
    return runRestoreImageJob(core, /** @type {any} */ (message), (inferMessage) => {
      return handle(core, inferMessage)
    })
  },
})
