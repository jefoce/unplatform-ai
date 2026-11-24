// @ts-check
import { startWorker } from '../onnx/worker-core.mjs'
import { executionProviders, handle } from './preprocess.mjs'

startWorker({ tool: 'blur-background', executionProviders, handle })
