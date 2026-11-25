// @ts-check
import { appleProviders } from '../onnx/execution-providers.mjs'
import { startWorker } from '../onnx/worker-core.mjs'
import { handle } from './preprocess.mjs'

startWorker({ tool: 'matting', executionProviders: appleProviders, handle })
