// @ts-check
import { startWorker } from '../onnx/worker-core.mjs'
import { executionProviders, handle } from './preprocess.mjs'

startWorker({ tool: 'smooth-motion', executionProviders, handle })
