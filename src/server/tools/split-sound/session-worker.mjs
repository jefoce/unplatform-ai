// @ts-check
import '../onnx/early-priority.mjs'

import { executionProvidersFor, intraOpThreadsFor } from '../onnx/execution-providers.mjs'
import { startWorker } from '../onnx/worker-core.mjs'
import { handle } from './separate.mjs'

startWorker({
  tool: 'split-sound',
  executionProviders: executionProvidersFor,
  intraOpNumThreads: intraOpThreadsFor,
  handle,
})
