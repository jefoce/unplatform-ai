import 'server-only'

import { type EnginePriorityMode, type PrioritySetter } from '../tools/onnx/process-priority'

export interface ToolPriorityOptions {
  platform?: NodeJS.Platform
  mainPid?: number
  mode?: EnginePriorityMode
  getPriority?: (pid: number) => number
  setPriority?: PrioritySetter
}

/**
 * Runs a local tool task without changing server priority on any OS.
 * Engine children and ffmpeg children carry the lowering on their own.
 */
export async function withToolBackgroundPriority<T>(
  task: () => Promise<T>,
  _options: ToolPriorityOptions = {},
): Promise<T> {
  return task()
}
