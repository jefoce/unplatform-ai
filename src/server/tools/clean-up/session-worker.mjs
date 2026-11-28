// @ts-check
import { executionProvidersFor } from '../onnx/execution-providers.mjs'
import { startWorker } from '../onnx/worker-core.mjs'
import { handle } from './preprocess.mjs'

startWorker({ tool: 'clean-up', executionProviders: executionProvidersFor, handle })
