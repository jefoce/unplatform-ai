// @ts-check
import { cpuOnly } from '../onnx/execution-providers.mjs'
import { startWorker } from '../onnx/worker-core.mjs'
import { handle } from './preprocess.mjs'

startWorker({ tool: 'smooth-motion', executionProviders: cpuOnly, handle })
