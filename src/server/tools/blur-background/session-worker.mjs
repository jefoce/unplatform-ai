// @ts-check
import { executionProvidersFor } from '../onnx/execution-providers.mjs'
import { startWorker } from '../onnx/worker-core.mjs'
import { handle } from './preprocess.mjs'

startWorker({ tool: 'blur-background', executionProviders: executionProvidersFor, handle })
