// @ts-check
import '../onnx/early-priority.mjs'

import { executionProvidersFor, intraOpThreadsFor } from '../onnx/execution-providers.mjs'
import { startWorker } from '../onnx/worker-core.mjs'
import { handle } from './preprocess.mjs'

startWorker({
  tool: 'smooth-motion',
  executionProviders: executionProvidersFor,
  intraOpNumThreads: intraOpThreadsFor,
  handle,
})
