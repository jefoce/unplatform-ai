// @ts-check
import { windowsProviders } from '../onnx/execution-providers.mjs'
import { startWorker } from '../onnx/worker-core.mjs'
import { handle } from './preprocess.mjs'

startWorker({ tool: 'upscale', executionProviders: windowsProviders, handle })
